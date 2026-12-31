/// <reference types="vite/client" />

// The bindings come from `cf workers types` (.cloudflare/types). Optional app
// secrets and settings listed under `secrets` / `features` in everyapp.config.ts
// are typed here so server code compiles whether or not live providers are configured.
declare namespace Cloudflare {
  interface Env {
    // Generated AES-256-GCM key for encrypting Tier 1 channel credentials in D1.
    OPEN_HERALD_CREDENTIAL_KEY?: string;

    // Tier 1 defaults
    BLUESKY_SERVICE_URL?: string;
    MASTODON_INSTANCE_URL?: string;

    // Tier 2 dev-only stand-in tokens for local `integrationFetch()` testing
    X_OAUTH_ACCESS_TOKEN?: string;
    SLACK_ACCESS_TOKEN?: string;

    // Tier 3 direct native OAuth stubs (optional future extensions)
    LINKEDIN_CLIENT_ID?: string;
    LINKEDIN_CLIENT_SECRET?: string;
    THREADS_APP_ID?: string;
    THREADS_APP_SECRET?: string;
    INSTAGRAM_APP_ID?: string;
    INSTAGRAM_APP_SECRET?: string;
    FACEBOOK_APP_ID?: string;
    FACEBOOK_APP_SECRET?: string;
    TIKTOK_CLIENT_KEY?: string;
    TIKTOK_CLIENT_SECRET?: string;
    YOUTUBE_CLIENT_ID?: string;
    YOUTUBE_CLIENT_SECRET?: string;
    PINTEREST_APP_ID?: string;
    PINTEREST_APP_SECRET?: string;
    REDDIT_CLIENT_ID?: string;
    REDDIT_CLIENT_SECRET?: string;
    DISCORD_WEBHOOK_URL?: string;
  }
}
