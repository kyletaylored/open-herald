import {
  connectUrl,
  gatewayRefusal,
  integrationFetch,
  integrationStatus,
} from "@every-app/sdk/server";
import { ALLOWED_MEDIA_MIME_TYPES } from "@/shared/media";
import {
  PROVIDER_SPECS,
  type SocialProviderId,
  validateProviderContent,
} from "@/shared/providers";
import {
  type ConnectionHealthResult,
  type ProviderCapabilities,
  type ProviderChannelContext,
  ProviderReconnectError,
  type ProviderRuntimeContext,
  type PublishPostPayload,
  type PublishPostResult,
  type SocialProviderAdapter,
} from "./types";

export const GATEWAY_OAUTH_PROVIDERS = {
  x: "x-oauth",
  slack: "slack",
} as const;

export type GatewaySocialProviderId = keyof typeof GATEWAY_OAUTH_PROVIDERS;
export type GatewayPresetId =
  (typeof GATEWAY_OAUTH_PROVIDERS)[GatewaySocialProviderId];

function cleanHandle(handle: string): string {
  return handle.replace(/^@+/, "").trim() || "openherald";
}

function resolveGatewayFetch(
  presetId: GatewayPresetId,
  channel: ProviderChannelContext,
  runtime?: ProviderRuntimeContext,
): typeof fetch {
  if (runtime?.fetchImpl) {
    return runtime.fetchImpl;
  }
  if (!runtime?.env) {
    throw new Error(
      `EveryApp runtime env is required for Gateway OAuth provider "${presetId}".`,
    );
  }
  const forTarget =
    runtime.isBackground && channel.gatewayConnectionOwnerUserId
      ? {
          background: true as const,
          userId: channel.gatewayConnectionOwnerUserId,
        }
      : undefined;
  return integrationFetch({
    env: runtime.env,
    provider: presetId,
    for: forTarget,
  });
}

async function handleGatewayError(
  res: Response,
  presetId: GatewayPresetId,
  runtime?: ProviderRuntimeContext,
): Promise<never> {
  const refusal = await gatewayRefusal(res.clone());
  if (refusal?.code === "integration_not_connected") {
    const link = runtime?.env
      ? connectUrl({
          env: runtime.env,
          provider: presetId,
          returnTo: runtime.returnTo,
        })
      : undefined;
    throw new ProviderReconnectError(
      `Gateway connection for "${presetId}" needs to be connected or re-authorized.`,
      link,
    );
  }
  const text = await res.text().catch(() => "");
  throw new Error(
    `Gateway OAuth request for "${presetId}" failed (${res.status})${refusal?.message ? `: ${refusal.message}` : text ? `: ${text.slice(0, 160)}` : ""}`,
  );
}

/**
 * Tier 2 adapter for EveryApp Gateway / Composio brokered OAuth providers.
 * No OAuth client secrets or refresh tokens are stored inside OpenHerald's D1.
 */
export class GatewayOAuthProviderAdapter implements SocialProviderAdapter {
  readonly tier = "gateway_oauth" as const;

  constructor(
    readonly provider: GatewaySocialProviderId,
    readonly presetId: GatewayPresetId,
  ) {}

  getCapabilities(): ProviderCapabilities {
    const spec = PROVIDER_SPECS[this.provider];
    return {
      characterLimit: spec.characterLimit,
      maxMediaCount: spec.maxMediaPerItem,
      supportedMimeTypes: ALLOWED_MEDIA_MIME_TYPES,
      supportsThreads: spec.maxThreadLength > 1,
      maxThreadLength: spec.maxThreadLength,
      requiresMedia: spec.requiresMedia,
    };
  }

  getCharacterLimit(): number {
    return PROVIDER_SPECS[this.provider].characterLimit;
  }

  validateContent(payload: PublishPostPayload) {
    return validateProviderContent(
      this.provider,
      payload.items.map((item) => ({
        content: item.content,
        mediaIds: item.media.map((m) => m.id),
      })),
    );
  }

  async checkConnectionHealth(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<ConnectionHealthResult> {
    if (!runtime?.env) {
      return {
        ok: false,
        state: "disconnected",
        error: "Runtime env unavailable to check Gateway connection.",
      };
    }

    try {
      const status = await integrationStatus({
        env: runtime.env,
        provider: this.presetId,
        for:
          runtime.isBackground && channel.gatewayConnectionOwnerUserId
            ? {
                background: true,
                userId: channel.gatewayConnectionOwnerUserId,
              }
            : undefined,
      });

      const link = status.configured
        ? connectUrl({
            env: runtime.env,
            provider: this.presetId,
            returnTo: runtime.returnTo,
          })
        : undefined;

      if (!status.configured) {
        return {
          ok: false,
          state: "disconnected",
          error:
            status.setup ??
            `Provider "${this.presetId}" is not configured on the Gateway.`,
        };
      }

      const oauthStatus = status as {
        ready: boolean;
        connection?: {
          label: string | null;
          ready: boolean;
          reconnect?: true;
        } | null;
      };

      if (oauthStatus.ready && oauthStatus.connection?.ready) {
        return {
          ok: true,
          state: "connected",
          accountLabel: oauthStatus.connection.label ?? channel.handle,
          connectUrl: link,
        };
      }

      if (oauthStatus.connection?.reconnect) {
        return {
          ok: false,
          state: "needs_reconnect",
          error: `Your ${this.presetId} connection expired or needs new scopes.`,
          connectUrl: link,
        };
      }

      return {
        ok: false,
        state: "disconnected",
        error: `Connect your ${this.presetId} account via the EveryApp Gateway.`,
        connectUrl: link,
      };
    } catch (err) {
      return {
        ok: false,
        state: "disconnected",
        error:
          err instanceof Error
            ? err.message
            : "Failed to check Gateway connection.",
      };
    }
  }

  async publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
    runtime?: ProviderRuntimeContext,
  ): Promise<PublishPostResult> {
    const validation = this.validateContent(payload);
    if (!validation.valid) {
      throw new Error(validation.errors[0] ?? "Content validation failed.");
    }

    const fetchImpl = resolveGatewayFetch(this.presetId, channel, runtime);

    if (this.provider === "x") {
      let firstId: string | null = null;
      let lastId: string | null = null;

      for (const item of payload.items) {
        const body: Record<string, unknown> = { text: item.content };
        if (lastId) {
          body.reply = { in_reply_to_tweet_id: lastId };
        }
        const res = await fetchImpl("https://api.x.com/2/tweets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          await handleGatewayError(res, this.presetId, runtime);
        }
        const data = (await res.json()) as { data?: { id?: string } };
        const id = data.data?.id;
        if (!id) {
          throw new Error("X API returned no tweet id.");
        }
        if (!firstId) firstId = id;
        lastId = id;
      }

      return {
        externalId: firstId ?? payload.postId,
        url: firstId
          ? `https://x.com/${encodeURIComponent(cleanHandle(channel.handle))}/status/${encodeURIComponent(firstId)}`
          : undefined,
      };
    }

    // Slack via Gateway OAuth / Composio (JSON body compatible with Composio)
    const targetChannel = cleanHandle(channel.handle);
    const text = payload.items.map((i) => i.content).join("\n\n");
    const res = await fetchImpl("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: targetChannel,
        text,
      }),
    });
    if (!res.ok) {
      await handleGatewayError(res, this.presetId, runtime);
    }
    const data = (await res.json()) as {
      ok?: boolean;
      ts?: string;
      channel?: string;
      error?: string;
    };
    if (!data.ok) {
      throw new Error(`Slack API error: ${data.error ?? "unknown_error"}`);
    }
    const ts = data.ts ?? payload.postId;
    const chId = data.channel ?? targetChannel;
    return {
      externalId: ts,
      url: `https://slack.com/archives/${encodeURIComponent(chId)}/p${ts.replace(".", "")}`,
    };
  }
}

export function isGatewaySocialProvider(
  provider: SocialProviderId,
): provider is GatewaySocialProviderId {
  return Object.hasOwn(GATEWAY_OAUTH_PROVIDERS, provider);
}
