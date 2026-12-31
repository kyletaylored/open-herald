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

/**
 * Tier 3 extensible hook for direct native OAuth integrations.
 * No OAuth app review flows are bundled here; drop in a concrete adapter when needed.
 */
export class NativeOAuthAdapterStub implements SocialProviderAdapter {
  readonly tier = "native_oauth" as const;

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
    _channel: ProviderChannelContext,
  ): Promise<ConnectionHealthResult> {
    return {
      ok: false,
      state: "disconnected",
      error: `Direct native OAuth for ${PROVIDER_SPECS[this.provider].label} is not enabled yet (Tier 3 stub).`,
    };
  }

  async publishPost(
    _channel: ProviderChannelContext,
    _payload: PublishPostPayload,
  ): Promise<PublishPostResult> {
    throw new Error(
      `Direct native OAuth adapter for ${PROVIDER_SPECS[this.provider].label} is not implemented yet. Use Tier 0 (mock), Tier 1 (token), or Tier 2 (Gateway OAuth).`,
    );
  }
}
