import {
  SOCIAL_PROVIDERS,
  type SocialProviderId,
} from "@/shared/providers";
import { MockSocialProviderAdapter } from "./mock";
import type { SocialProviderAdapter } from "./types";

const mockAdapters = new Map<SocialProviderId, SocialProviderAdapter>(
  SOCIAL_PROVIDERS.map((provider) => [
    provider,
    new MockSocialProviderAdapter(provider),
  ]),
);

/**
 * Returns the provider adapter for a social platform.
 * Currently returns the Mock/Dry-Run adapter so scheduling, publishing, and
 * error handling work end-to-end without live OAuth credentials.
 */
export function getProviderAdapter(
  provider: SocialProviderId,
): SocialProviderAdapter {
  const adapter = mockAdapters.get(provider);
  if (!adapter) {
    throw new Error(`Unsupported social provider: ${provider}`);
  }
  return adapter;
}

export type {
  ProviderChannelContext,
  PublishMediaAttachment,
  PublishPostItemPayload,
  PublishPostPayload,
  PublishPostResult,
  SocialProviderAdapter,
} from "./types";
