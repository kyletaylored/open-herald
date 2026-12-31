import { ALLOWED_MEDIA_MIME_TYPES } from "@/shared/media";
import {
  PROVIDER_SPECS,
  type SocialProviderId,
  validateProviderContent,
} from "@/shared/providers";
import type {
  ConnectionHealthResult,
  ProviderCapabilities,
  ProviderChannelContext,
  PublishPostPayload,
  PublishPostResult,
  SocialProviderAdapter,
} from "./types";

function cleanHandle(handle: string): string {
  return handle.replace(/^@+/, "").trim() || "openherald";
}

function makeMockId(provider: SocialProviderId): string {
  const short = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return `mock_${provider}_${short}`;
}

export class MockSocialProviderAdapter implements SocialProviderAdapter {
  readonly tier = "mock" as const;

  constructor(readonly provider: SocialProviderId) {}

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
  ): Promise<ConnectionHealthResult> {
    if (channel.simulateFailure) {
      return {
        ok: false,
        state: "needs_reconnect",
        error: `Simulated health check failure on "${channel.name}".`,
      };
    }
    return {
      ok: true,
      state: "mock",
      accountLabel: channel.handle,
    };
  }

  async publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
  ): Promise<PublishPostResult> {
    const validation = this.validateContent(payload);
    if (!validation.valid) {
      throw new Error(validation.errors[0] ?? "Content validation failed.");
    }

    if (channel.simulateFailure) {
      throw new Error(
        `Simulated failure on ${PROVIDER_SPECS[this.provider].label} channel "${channel.name}".`,
      );
    }

    if (payload.items.some((item) => item.content.includes("[FAIL_MOCK]"))) {
      throw new Error(
        `Simulated failure triggered by [FAIL_MOCK] marker for ${PROVIDER_SPECS[this.provider].label}.`,
      );
    }

    const externalId = makeMockId(this.provider);
    const url = PROVIDER_SPECS[this.provider].mockUrlTemplate
      .replace("{handle}", encodeURIComponent(cleanHandle(channel.handle)))
      .replace("{id}", encodeURIComponent(externalId));

    return { externalId, url };
  }
}
