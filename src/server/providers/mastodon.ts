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
  PublishMediaAttachment,
  PublishPostPayload,
  PublishPostResult,
  SocialProviderAdapter,
} from "./types";

function resolveInstanceOrigin(
  channel: ProviderChannelContext,
  runtime?: ProviderRuntimeContext,
): string {
  const configured =
    channel.instanceUrl ??
    (typeof runtime?.env?.MASTODON_INSTANCE_URL === "string"
      ? runtime.env.MASTODON_INSTANCE_URL
      : null);
  if (!configured) {
    throw new Error(
      "Mastodon instance URL is required (e.g. https://mastodon.social).",
    );
  }
  return assertSafePublicHttpsUrl(configured);
}

/**
 * Tier 1 Mastodon adapter using a validated instance URL + access token.
 */
export class MastodonProviderAdapter implements SocialProviderAdapter {
  readonly provider = "mastodon" as const;
  readonly tier = "token" as const;

  getCapabilities(): ProviderCapabilities {
    const spec = PROVIDER_SPECS.mastodon;
    return {
      characterLimit: spec.characterLimit,
      maxMediaCount: spec.maxMediaPerItem,
      supportedMimeTypes: ALLOWED_MEDIA_MIME_TYPES,
      supportsThreads: true,
      maxThreadLength: spec.maxThreadLength,
      requiresMedia: false,
    };
  }

  getCharacterLimit(): number {
    return PROVIDER_SPECS.mastodon.characterLimit;
  }

  validateContent(payload: PublishPostPayload) {
    return validateProviderContent(
      "mastodon",
      payload.items.map((item) => ({
        content: item.content,
        mediaIds: item.media.map((m) => m.id),
      })),
    );
  }

  private async uploadMedia(
    origin: string,
    token: string,
    media: PublishMediaAttachment,
    runtime: ProviderRuntimeContext | undefined,
    fetchImpl: typeof fetch,
  ): Promise<string> {
    if (!media.r2Key || !runtime?.mediaBucket) {
      throw new Error("R2 media bucket is required to upload Mastodon media.");
    }
    const obj = await runtime.mediaBucket.get(media.r2Key);
    if (!obj) {
      throw new Error(`Media object "${media.filename}" was not found in R2.`);
    }
    const bytes = await obj.arrayBuffer();
    const form = new FormData();
    form.append(
      "file",
      new File([bytes], media.filename, { type: media.mimeType }),
    );
    if (media.altText) {
      form.append("description", media.altText);
    }

    const res = await fetchImpl(`${origin}/api/v2/media`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    });
    if (!res.ok) {
      throw new Error(`Mastodon media upload failed (${res.status}).`);
    }
    const data = (await res.json()) as { id?: string };
    if (!data.id) {
      throw new Error("Mastodon media upload returned no id.");
    }
    return data.id;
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
          error: "Missing Mastodon access token.",
        };
      }
      const origin = resolveInstanceOrigin(channel, runtime);
      const fetchImpl = runtime?.fetchImpl ?? fetch;
      const res = await fetchImpl(
        `${origin}/api/v1/accounts/verify_credentials`,
        {
          headers: {
            Authorization: `Bearer ${channel.decryptedSecret}`,
          },
        },
      );
      if (!res.ok) {
        return {
          ok: false,
          state: "needs_reconnect",
          error: `Mastodon token verification failed (${res.status}).`,
        };
      }
      const account = (await res.json()) as { acct?: string; username?: string };
      return {
        ok: true,
        state: "connected",
        accountLabel: account.acct
          ? `@${account.acct}`
          : account.username
            ? `@${account.username}`
            : channel.handle,
      };
    } catch (err) {
      return {
        ok: false,
        state: "needs_reconnect",
        error:
          err instanceof Error ? err.message : "Mastodon health check failed.",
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
      throw new Error("Missing Mastodon access token for channel.");
    }

    const origin = resolveInstanceOrigin(channel, runtime);
    const fetchImpl = runtime?.fetchImpl ?? fetch;

    let firstStatus: { id: string; url?: string } | null = null;
    let lastStatusId: string | null = null;

    for (const item of payload.items) {
      const mediaIds: string[] = [];
      for (const media of item.media) {
        const uploadedId = await this.uploadMedia(
          origin,
          channel.decryptedSecret,
          media,
          runtime,
          fetchImpl,
        );
        mediaIds.push(uploadedId);
      }

      const body: Record<string, unknown> = {
        status: item.content,
      };
      if (mediaIds.length > 0) {
        body.media_ids = mediaIds;
      }
      if (lastStatusId) {
        body.in_reply_to_id = lastStatusId;
      }

      const res = await fetchImpl(`${origin}/api/v1/statuses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${channel.decryptedSecret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(
          `Mastodon publish failed (${res.status})${text ? `: ${text.slice(0, 160)}` : ""}`,
        );
      }

      const created = (await res.json()) as { id?: string; url?: string };
      if (!created.id) {
        throw new Error("Mastodon returned no status id.");
      }
      if (!firstStatus) {
        firstStatus = { id: created.id, url: created.url };
      }
      lastStatusId = created.id;
    }

    return {
      externalId: firstStatus?.id ?? payload.postId,
      url: firstStatus?.url,
    };
  }
}
