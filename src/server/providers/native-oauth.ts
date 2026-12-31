import { ALLOWED_MEDIA_MIME_TYPES } from "@/shared/media";
import {
  PROVIDER_SPECS,
  validateProviderContent,
} from "@/shared/providers";
import {
  NATIVE_OAUTH_PROVIDERS,
  type NativeOAuthProviderId,
  type OAuthTokenBundle,
  isTokenExpiringSoon,
  parseTokenBundle,
  refreshOAuthToken,
  serializeTokenBundle,
} from "./oauth-core";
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

function cleanHandle(handle: string): string {
  return handle.replace(/^@+/, "").trim();
}

/**
 * Tier 3 direct native OAuth adapter for platforms without a Gateway/Composio preset.
 * Handles automatic token refresh (persisted via `runtime.onTokenRefreshed`),
 * lightweight health verification, and real HTTP publishing for all 8 Tier 3 platforms.
 */
export class NativeOAuthProviderAdapter implements SocialProviderAdapter {
  readonly tier = "native_oauth" as const;

  constructor(readonly provider: NativeOAuthProviderId) {}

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

  private async ensureFreshBundle(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<OAuthTokenBundle> {
    let bundle = parseTokenBundle(channel.decryptedSecret);
    if (isTokenExpiringSoon(bundle) && bundle.refreshToken) {
      const fetchImpl = runtime?.fetchImpl ?? fetch;
      bundle = await refreshOAuthToken(
        this.provider,
        bundle,
        runtime?.env,
        fetchImpl,
      );
      if (runtime?.onTokenRefreshed) {
        await runtime.onTokenRefreshed(serializeTokenBundle(bundle));
      }
    }
    return bundle;
  }

  async checkConnectionHealth(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<ConnectionHealthResult> {
    const cfg = NATIVE_OAUTH_PROVIDERS[this.provider];
    try {
      const bundle = await this.ensureFreshBundle(channel, runtime);
      if (!cfg.profileUrl) {
        return {
          ok: true,
          state: "connected",
          accountLabel: bundle.handle ?? channel.handle,
        };
      }
      const fetchImpl = runtime?.fetchImpl ?? fetch;
      const res = await fetchImpl(cfg.profileUrl, {
        headers: {
          Authorization: `Bearer ${bundle.accessToken}`,
          Accept: "application/json",
        },
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          state: "needs_reconnect",
          error: `${cfg.label} authorization expired (${res.status}).`,
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          state: "needs_reconnect",
          error: `${cfg.label} health check failed (${res.status}).`,
        };
      }
      return {
        ok: true,
        state: "connected",
        accountLabel: bundle.handle ?? channel.handle,
      };
    } catch (err) {
      return {
        ok: false,
        state:
          err instanceof ProviderReconnectError
            ? "needs_reconnect"
            : "disconnected",
        error:
          err instanceof Error
            ? err.message
            : `${cfg.label} health check failed.`,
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

    const bundle = await this.ensureFreshBundle(channel, runtime);
    const fetchImpl = runtime?.fetchImpl ?? fetch;
    const firstItem = payload.items[0]!;
    const accountId = bundle.accountId ?? cleanHandle(channel.handle);

    const assertOk = async (res: Response, action: string) => {
      if (res.status === 401 || res.status === 403) {
        throw new ProviderReconnectError(
          `${NATIVE_OAUTH_PROVIDERS[this.provider].label} rejected credentials (${res.status}). Please reconnect.`,
        );
      }
      if (!res.ok) {
        throw new Error(
          `${NATIVE_OAUTH_PROVIDERS[this.provider].label} ${action} failed (${res.status}).`,
        );
      }
    };

    switch (this.provider) {
      case "linkedin": {
        const authorUrn = accountId.startsWith("urn:")
          ? accountId
          : `urn:li:person:${accountId}`;
        const res = await fetchImpl("https://api.linkedin.com/rest/posts", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bundle.accessToken}`,
            "Content-Type": "application/json",
            "LinkedIn-Version": "202405",
            "X-Restli-Protocol-Version": "2.0.0",
          },
          body: JSON.stringify({
            author: authorUrn,
            commentary: firstItem.content,
            visibility: "PUBLIC",
            distribution: {
              feedDistribution: "MAIN_FEED",
              targetEntities: [],
              thirdPartyDistributionChannels: [],
            },
            lifecycleState: "PUBLISHED",
          }),
        });
        await assertOk(res, "publish");
        const postId =
          res.headers.get("x-restli-id") ??
          ((await res.json().catch(() => ({}))) as { id?: string }).id ??
          payload.postId;
        return {
          externalId: postId,
          url: `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}`,
        };
      }

      case "threads": {
        const createRes = await fetchImpl(
          `https://graph.threads.net/v1.0/${encodeURIComponent(accountId)}/threads`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              media_type: "TEXT",
              text: firstItem.content,
            }),
          },
        );
        await assertOk(createRes, "container creation");
        const container = (await createRes.json()) as { id?: string };
        if (!container.id) {
          throw new Error("Threads returned no container id.");
        }
        const pubRes = await fetchImpl(
          `https://graph.threads.net/v1.0/${encodeURIComponent(accountId)}/threads_publish`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ creation_id: container.id }),
          },
        );
        await assertOk(pubRes, "publish");
        const published = (await pubRes.json()) as { id?: string };
        const id = published.id ?? container.id;
        return {
          externalId: id,
          url: `https://www.threads.net/@${encodeURIComponent(cleanHandle(channel.handle))}/post/${encodeURIComponent(id)}`,
        };
      }

      case "instagram": {
        const createRes = await fetchImpl(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(accountId)}/media`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              caption: firstItem.content,
              media_type: firstItem.media[0]?.mimeType.startsWith("video/")
                ? "REELS"
                : "IMAGE",
            }),
          },
        );
        await assertOk(createRes, "media container creation");
        const container = (await createRes.json()) as { id?: string };
        if (!container.id) {
          throw new Error("Instagram returned no media container id.");
        }
        const pubRes = await fetchImpl(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(accountId)}/media_publish`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ creation_id: container.id }),
          },
        );
        await assertOk(pubRes, "publish");
        const published = (await pubRes.json()) as { id?: string };
        const id = published.id ?? container.id;
        return {
          externalId: id,
          url: `https://www.instagram.com/p/${encodeURIComponent(id)}/`,
        };
      }

      case "facebook": {
        const res = await fetchImpl(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(accountId)}/feed`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ message: firstItem.content }),
          },
        );
        await assertOk(res, "publish");
        const data = (await res.json()) as { id?: string };
        const id = data.id ?? payload.postId;
        return {
          externalId: id,
          url: `https://www.facebook.com/${encodeURIComponent(id)}`,
        };
      }

      case "youtube": {
        const videoMedia = firstItem.media[0];
        if (!videoMedia?.r2Key || !runtime?.mediaBucket) {
          throw new Error(
            "YouTube upload requires a video attachment in R2.",
          );
        }
        const obj = await runtime.mediaBucket.get(videoMedia.r2Key);
        if (!obj) {
          throw new Error(
            `Video "${videoMedia.filename}" was not found in R2.`,
          );
        }
        const bytes = await obj.arrayBuffer();
        const form = new FormData();
        form.append(
          "metadata",
          new Blob(
            [
              JSON.stringify({
                snippet: {
                  title: firstItem.content.slice(0, 100) || videoMedia.filename,
                  description: firstItem.content,
                },
                status: { privacyStatus: "public" },
              }),
            ],
            { type: "application/json" },
          ),
        );
        form.append(
          "media",
          new File([bytes], videoMedia.filename, {
            type: videoMedia.mimeType,
          }),
        );
        const res = await fetchImpl(
          "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${bundle.accessToken}` },
            body: form,
          },
        );
        await assertOk(res, "upload");
        const data = (await res.json()) as { id?: string };
        const id = data.id ?? payload.postId;
        return {
          externalId: id,
          url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
        };
      }

      case "tiktok": {
        const res = await fetchImpl(
          "https://open.tiktokapis.com/v2/post/publish/video/init/",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${bundle.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              post_info: {
                title: firstItem.content.slice(0, 150),
                privacy_level: "PUBLIC_TO_EVERYONE",
              },
              source_info: {
                source: "FILE_UPLOAD",
                video_size: firstItem.media[0]?.sizeBytes ?? 0,
              },
            }),
          },
        );
        await assertOk(res, "publish init");
        const data = (await res.json()) as {
          data?: { publish_id?: string };
        };
        const id = data.data?.publish_id ?? payload.postId;
        return {
          externalId: id,
          url: `https://www.tiktok.com/@${encodeURIComponent(cleanHandle(channel.handle))}/video/${encodeURIComponent(id)}`,
        };
      }

      case "pinterest": {
        const res = await fetchImpl("https://api.pinterest.com/v5/pins", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bundle.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            board_id: bundle.extra?.boardId ?? accountId,
            title: firstItem.content.slice(0, 100),
            description: firstItem.content,
            alt_text: firstItem.media[0]?.altText ?? undefined,
          }),
        });
        await assertOk(res, "publish");
        const data = (await res.json()) as { id?: string };
        const id = data.id ?? payload.postId;
        return {
          externalId: id,
          url: `https://www.pinterest.com/pin/${encodeURIComponent(id)}/`,
        };
      }

      case "reddit": {
        const subreddit = cleanHandle(channel.handle).replace(/^r\//i, "");
        const form = new URLSearchParams();
        form.set("sr", subreddit);
        form.set("kind", "self");
        form.set("title", firstItem.content.slice(0, 300));
        form.set("text", firstItem.content);
        form.set("api_type", "json");
        const res = await fetchImpl("https://oauth.reddit.com/api/submit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bundle.accessToken}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
        });
        await assertOk(res, "submit");
        const data = (await res.json()) as {
          json?: { data?: { id?: string; url?: string } };
        };
        const id = data.json?.data?.id ?? payload.postId;
        return {
          externalId: id,
          url:
            data.json?.data?.url ??
            `https://www.reddit.com/r/${encodeURIComponent(subreddit)}/comments/${encodeURIComponent(id)}/`,
        };
      }
    }
  }
}
