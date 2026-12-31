/// <reference types="vite/client" />

// The bindings come from `cf workers types` (.cloudflare/types). Optional app
// secrets and settings listed under `features` in everyapp.config.ts are typed
// here so server code compiles whether or not live providers are configured.
declare namespace Cloudflare {
  interface Env {
    X_CLIENT_ID?: string;
    X_CLIENT_SECRET?: string;
    LINKEDIN_CLIENT_ID?: string;
    LINKEDIN_CLIENT_SECRET?: string;
    THREADS_APP_ID?: string;
    THREADS_APP_SECRET?: string;
    BLUESKY_SERVICE_URL?: string;
    BLUESKY_APP_PASSWORD?: string;
    MASTODON_INSTANCE_URL?: string;
    MASTODON_CLIENT_ID?: string;
    MASTODON_CLIENT_SECRET?: string;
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
    SLACK_BOT_TOKEN?: string;
  }
}
