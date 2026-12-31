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

const BLUESKY_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

interface BskySession {
  accessJwt: string;
  did: string;
  handle: string;
}

interface BskyBlobRef {
  $type: "blob";
  ref: { $link: string };
  mimeType: string;
  size: number;
}

interface BskyPostRef {
  uri: string;
  cid: string;
}

function resolvePdsOrigin(
  channel: ProviderChannelContext,
  runtime?: ProviderRuntimeContext,
): string {
  const configured =
    channel.instanceUrl ??
    (typeof runtime?.env?.BLUESKY_SERVICE_URL === "string"
      ? runtime.env.BLUESKY_SERVICE_URL
      : null) ??
    "https://bsky.social";
  return assertSafePublicHttpsUrl(configured);
}

function cleanIdentifier(handle: string): string {
  return handle.replace(/^@+/, "").trim();
}

function extractRkey(atUri: string): string {
  const parts = atUri.split("/");
  return parts[parts.length - 1] ?? "";
}

/**
 * Tier 1 Bluesky adapter using AT Protocol handle + app password.
 */
export class BlueskyProviderAdapter implements SocialProviderAdapter {
  readonly provider = "bluesky" as const;
  readonly tier = "token" as const;

  getCapabilities(): ProviderCapabilities {
    const spec = PROVIDER_SPECS.bluesky;
    return {
      characterLimit: spec.characterLimit,
      maxMediaCount: spec.maxMediaPerItem,
      supportedMimeTypes: BLUESKY_IMAGE_MIMES,
      supportsThreads: true,
      maxThreadLength: spec.maxThreadLength,
      requiresMedia: false,
    };
  }

  getCharacterLimit(): number {
    return PROVIDER_SPECS.bluesky.characterLimit;
  }

  validateContent(payload: PublishPostPayload) {
    return validateProviderContent(
      "bluesky",
      payload.items.map((item) => ({
        content: item.content,
        mediaIds: item.media.map((m) => m.id),
      })),
    );
  }

  private async createSession(
    pdsOrigin: string,
    channel: ProviderChannelContext,
    fetchImpl: typeof fetch,
  ): Promise<BskySession> {
    if (!channel.decryptedSecret) {
      throw new Error("Missing Bluesky app password for channel.");
    }
    const identifier = cleanIdentifier(channel.handle);
    if (!identifier) {
      throw new Error("Missing Bluesky handle for channel.");
    }

    const res = await fetchImpl(
      `${pdsOrigin}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password: channel.decryptedSecret,
        }),
      },
    );

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        `Bluesky authentication failed (${res.status})${text ? `: ${text.slice(0, 160)}` : ""}`,
      );
    }

    const data = (await res.json()) as Partial<BskySession>;
    if (!data.accessJwt || !data.did || !data.handle) {
      throw new Error("Bluesky createSession returned an incomplete response.");
    }
    return {
      accessJwt: data.accessJwt,
      did: data.did,
      handle: data.handle,
    };
  }

  private async uploadBlob(
    pdsOrigin: string,
    session: BskySession,
    media: PublishMediaAttachment,
    runtime: ProviderRuntimeContext | undefined,
    fetchImpl: typeof fetch,
  ): Promise<BskyBlobRef> {
    if (
      !(BLUESKY_IMAGE_MIMES as readonly string[]).includes(media.mimeType)
    ) {
      throw new Error(
        `Bluesky does not support MIME type "${media.mimeType}" for blob upload.`,
      );
    }
    if (!media.r2Key || !runtime?.mediaBucket) {
      throw new Error("R2 media bucket is required to upload Bluesky media.");
    }
    const obj = await runtime.mediaBucket.get(media.r2Key);
    if (!obj) {
      throw new Error(`Media object "${media.filename}" was not found in R2.`);
    }
    const bytes = await obj.arrayBuffer();
    const res = await fetchImpl(
      `${pdsOrigin}/xrpc/com.atproto.repo.uploadBlob`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessJwt}`,
          "Content-Type": media.mimeType,
        },
        body: bytes,
      },
    );
    if (!res.ok) {
      throw new Error(`Bluesky blob upload failed (${res.status}).`);
    }
    const body = (await res.json()) as { blob?: BskyBlobRef };
    if (!body.blob) {
      throw new Error("Bluesky uploadBlob returned no blob reference.");
    }
    return body.blob;
  }

  async checkConnectionHealth(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<ConnectionHealthResult> {
    try {
      const fetchImpl = runtime?.fetchImpl ?? fetch;
      const pdsOrigin = resolvePdsOrigin(channel, runtime);
      const session = await this.createSession(pdsOrigin, channel, fetchImpl);
      return {
        ok: true,
        state: "connected",
        accountLabel: `@${session.handle}`,
      };
    } catch (err) {
      return {
        ok: false,
        state: "needs_reconnect",
        error: err instanceof Error ? err.message : "Bluesky health check failed.",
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

    const fetchImpl = runtime?.fetchImpl ?? fetch;
    const pdsOrigin = resolvePdsOrigin(channel, runtime);
    const session = await this.createSession(pdsOrigin, channel, fetchImpl);

    let rootRef: BskyPostRef | null = null;
    let parentRef: BskyPostRef | null = null;

    for (const item of payload.items) {
      const record: Record<string, unknown> = {
        $type: "app.bsky.feed.post",
        text: item.content,
        createdAt: new Date().toISOString(),
      };

      if (rootRef && parentRef) {
        record.reply = {
          root: rootRef,
          parent: parentRef,
        };
      }

      if (item.media.length > 0) {
        const images = [];
        for (const media of item.media) {
          const blob = await this.uploadBlob(
            pdsOrigin,
            session,
            media,
            runtime,
            fetchImpl,
          );
          images.push({
            image: blob,
            alt: media.altText ?? media.filename,
          });
        }
        record.embed = {
          $type: "app.bsky.embed.images",
          images,
        };
      }

      const res = await fetchImpl(
        `${pdsOrigin}/xrpc/com.atproto.repo.createRecord`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.accessJwt}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            repo: session.did,
            collection: "app.bsky.feed.post",
            record,
          }),
        },
      );

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(
          `Bluesky publish failed (${res.status})${text ? `: ${text.slice(0, 160)}` : ""}`,
        );
      }

      const created = (await res.json()) as Partial<BskyPostRef>;
      if (!created.uri || !created.cid) {
        throw new Error("Bluesky createRecord returned no uri/cid.");
      }
      const ref: BskyPostRef = { uri: created.uri, cid: created.cid };
      if (!rootRef) rootRef = ref;
      parentRef = ref;
    }

    const rkey = rootRef ? extractRkey(rootRef.uri) : "";
    return {
      externalId: rootRef?.uri ?? payload.postId,
      url: rkey
        ? `https://bsky.app/profile/${encodeURIComponent(session.handle)}/post/${encodeURIComponent(rkey)}`
        : undefined,
    };
  }
}
