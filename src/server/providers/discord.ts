import { ALLOWED_MEDIA_MIME_TYPES } from "@/shared/media";
import {
  PROVIDER_SPECS,
  validateProviderContent,
} from "@/shared/providers";
import { assertSafePublicHttpsUrl } from "./security";
import type {
  ConnectionHealthResult,
  ProviderCapabilities,
  ProviderChannelContext,
  ProviderRuntimeContext,
  PublishPostPayload,
  PublishPostResult,
  SocialProviderAdapter,
} from "./types";

const ALLOWED_DISCORD_HOSTS = new Set([
  "discord.com",
  "ptb.discord.com",
  "canary.discord.com",
  "discordapp.com",
]);

const DISCORD_WEBHOOK_PATH_RE =
  /^\/api\/(v\d+\/)?webhooks\/\d+\/[A-Za-z0-9_-]+$/;

/**
 * Validates that a Discord webhook URL is a safe public HTTPS URL targeting
 * an official Discord webhook endpoint. Prevents SSRF and arbitrary outbound POSTs.
 */
export function assertValidDiscordWebhookUrl(rawUrl: string): string {
  const origin = assertSafePublicHttpsUrl(rawUrl);
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase();

  if (!ALLOWED_DISCORD_HOSTS.has(host)) {
    throw new Error(
      "Discord webhook URL must point to discord.com, ptb.discord.com, canary.discord.com, or discordapp.com.",
    );
  }

  if (!DISCORD_WEBHOOK_PATH_RE.test(parsed.pathname)) {
    throw new Error(
      "Discord webhook URL must match /api/webhooks/<id>/<token>.",
    );
  }

  return `${origin}${parsed.pathname}`;
}

interface DiscordWebhookMetadata {
  id?: string;
  name?: string;
  channel_id?: string;
  guild_id?: string;
}

interface DiscordMessageResponse {
  id?: string;
  channel_id?: string;
}

/**
 * Tier 1 Discord adapter publishing via an encrypted webhook URL.
 * Supports text-only JSON messages and R2 media attachments via multipart/form-data.
 */
export class DiscordWebhookProviderAdapter implements SocialProviderAdapter {
  readonly provider = "discord" as const;
  readonly tier = "token" as const;

  getCapabilities(): ProviderCapabilities {
    const spec = PROVIDER_SPECS.discord;
    return {
      characterLimit: spec.characterLimit,
      maxMediaCount: spec.maxMediaPerItem,
      supportedMimeTypes: ALLOWED_MEDIA_MIME_TYPES,
      supportsThreads: false,
      maxThreadLength: spec.maxThreadLength,
      requiresMedia: false,
    };
  }

  getCharacterLimit(): number {
    return PROVIDER_SPECS.discord.characterLimit;
  }

  validateContent(payload: PublishPostPayload) {
    return validateProviderContent(
      "discord",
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
    try {
      if (!channel.decryptedSecret) {
        return {
          ok: false,
          state: "disconnected",
          error: "Missing Discord webhook URL.",
        };
      }
      const webhookUrl = assertValidDiscordWebhookUrl(channel.decryptedSecret);
      const fetchImpl = runtime?.fetchImpl ?? fetch;
      const res = await fetchImpl(webhookUrl, { method: "GET" });
      if (!res.ok) {
        return {
          ok: false,
          state: "needs_reconnect",
          error: `Discord webhook check failed (${res.status}).`,
        };
      }
      const meta = (await res.json()) as DiscordWebhookMetadata;
      return {
        ok: true,
        state: "connected",
        accountLabel: meta.name ?? channel.name,
      };
    } catch (err) {
      return {
        ok: false,
        state: "needs_reconnect",
        error:
          err instanceof Error
            ? err.message
            : "Discord webhook health check failed.",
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
    if (!channel.decryptedSecret) {
      throw new Error("Missing Discord webhook URL for channel.");
    }

    const webhookUrl = assertValidDiscordWebhookUrl(channel.decryptedSecret);
    const fetchImpl = runtime?.fetchImpl ?? fetch;
    const item = payload.items[0]!;
    const endpoint = `${webhookUrl}?wait=true`;

    let res: Response;
    if (item.media.length > 0) {
      if (!runtime?.mediaBucket) {
        throw new Error("R2 media bucket is required to upload Discord media.");
      }
      const form = new FormData();
      form.append(
        "payload_json",
        JSON.stringify({
          content: item.content,
          attachments: item.media.map((m, idx) => ({
            id: idx,
            filename: m.filename,
            description: m.altText ?? undefined,
          })),
        }),
      );
      for (let i = 0; i < item.media.length; i++) {
        const media = item.media[i]!;
        if (!media.r2Key) {
          throw new Error(`Missing R2 key for media "${media.filename}".`);
        }
        const obj = await runtime.mediaBucket.get(media.r2Key);
        if (!obj) {
          throw new Error(
            `Media object "${media.filename}" was not found in R2.`,
          );
        }
        const bytes = await obj.arrayBuffer();
        form.append(
          `files[${i}]`,
          new File([bytes], media.filename, { type: media.mimeType }),
        );
      }
      res = await fetchImpl(endpoint, { method: "POST", body: form });
    } else {
      res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: item.content }),
      });
    }

    if (!res.ok) {
      throw new Error(`Discord webhook publish failed (${res.status}).`);
    }

    const created = (await res.json()) as DiscordMessageResponse;
    if (!created.id) {
      throw new Error("Discord webhook returned no message id.");
    }
    const chId = created.channel_id ?? "@me";
    return {
      externalId: created.id,
      url: `https://discord.com/channels/@me/${encodeURIComponent(chId)}/${encodeURIComponent(created.id)}`,
    };
  }
}
