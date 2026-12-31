import {
  SOCIAL_PROVIDERS,
  type SocialProviderId,
} from "@/shared/providers";
import { BlueskyProviderAdapter } from "./bluesky";
import { DiscordWebhookProviderAdapter } from "./discord";
import {
  GATEWAY_OAUTH_PROVIDERS,
  GatewayOAuthProviderAdapter,
  isGatewaySocialProvider,
} from "./gateway-oauth";
import { MastodonProviderAdapter } from "./mastodon";
import { MockSocialProviderAdapter } from "./mock";
import { NativeOAuthProviderAdapter } from "./native-oauth";
import {
  NATIVE_OAUTH_PROVIDER_IDS,
  isNativeOAuthProvider,
} from "./oauth-core";
import type { ProviderAuthTier, SocialProviderAdapter } from "./types";

const mockAdapters = new Map<SocialProviderId, SocialProviderAdapter>(
  SOCIAL_PROVIDERS.map((provider) => [
    provider,
    new MockSocialProviderAdapter(provider),
  ]),
);

const tokenAdapters = new Map<SocialProviderId, SocialProviderAdapter>([
  ["bluesky", new BlueskyProviderAdapter()],
  ["mastodon", new MastodonProviderAdapter()],
  ["discord", new DiscordWebhookProviderAdapter()],
]);

const gatewayOAuthAdapters = new Map<SocialProviderId, SocialProviderAdapter>([
  ["x", new GatewayOAuthProviderAdapter("x", GATEWAY_OAUTH_PROVIDERS.x)],
  [
    "slack",
    new GatewayOAuthProviderAdapter("slack", GATEWAY_OAUTH_PROVIDERS.slack),
  ],
]);

const nativeOAuthAdapters = new Map<SocialProviderId, SocialProviderAdapter>(
  NATIVE_OAUTH_PROVIDER_IDS.map((provider) => [
    provider,
    new NativeOAuthProviderAdapter(provider),
  ]),
);

/**
 * Returns the Tier 0 Mock/Dry-Run adapter for backward compatibility.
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

/**
 * Resolves the concrete adapter across all 3 tiers:
 * - Tier 0 (`mock`): Dry-run adapter (default)
 * - Tier 1 (`token`): Direct token / app-password / webhook adapters (Bluesky, Mastodon, Discord)
 * - Tier 2 (`gateway_oauth`): EveryApp Gateway / Composio OAuth (X, Slack)
 * - Tier 3 (`native_oauth`): Direct native OAuth 2.0 adapters (LinkedIn, Threads, Instagram, Facebook, YouTube, TikTok, Pinterest, Reddit)
 */
export function resolveProviderAdapter(
  provider: SocialProviderId,
  authTier: ProviderAuthTier,
): SocialProviderAdapter {
  if (authTier === "mock") {
    return getProviderAdapter(provider);
  }
  if (authTier === "token") {
    const adapter = tokenAdapters.get(provider);
    if (!adapter) {
      throw new Error(
        `Tier 1 token auth is currently supported for Bluesky, Mastodon, and Discord (got "${provider}").`,
      );
    }
    return adapter;
  }
  if (authTier === "gateway_oauth") {
    if (!isGatewaySocialProvider(provider)) {
      throw new Error(
        `Tier 2 Gateway OAuth is currently wired for X and Slack (got "${provider}").`,
      );
    }
    return gatewayOAuthAdapters.get(provider)!;
  }
  if (!isNativeOAuthProvider(provider)) {
    throw new Error(
      `Tier 3 direct native OAuth is not available for "${provider}".`,
    );
  }
  return nativeOAuthAdapters.get(provider)!;
}

export { GATEWAY_OAUTH_PROVIDERS, isGatewaySocialProvider };
export {
  ProviderReconnectError,
  type ConnectionHealthResult,
  type ConnectionState,
  type ProviderAuthTier,
  type ProviderCapabilities,
  type ProviderChannelContext,
  type ProviderRuntimeContext,
  type PublishMediaAttachment,
  type PublishPostItemPayload,
  type PublishPostPayload,
  type PublishPostResult,
  type SocialProviderAdapter,
} from "./types";
