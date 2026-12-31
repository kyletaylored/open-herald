import {
  PROVIDER_SPECS,
  type SocialProviderId,
  validateProviderContent,
} from "@/shared/providers";
import type {
  ProviderChannelContext,
  PublishMediaAttachment,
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
  constructor(readonly provider: SocialProviderId) {}

  getCharacterLimit(): number {
    return PROVIDER_SPECS[this.provider].characterLimit;
  }

  validateContent(content: string, media: PublishMediaAttachment[]) {
    return validateProviderContent(this.provider, [
      { content, mediaIds: media.map((m) => m.id) },
    ]);
  }

  async publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
  ): Promise<PublishPostResult> {
    const validation = validateProviderContent(
      this.provider,
      payload.items.map((item) => ({
        content: item.content,
        mediaIds: item.media.map((m) => m.id),
      })),
    );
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
