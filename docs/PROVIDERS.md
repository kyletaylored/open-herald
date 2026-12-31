# Social Providers & Configuration

OpenHerald separates scheduling and UI logic from individual social network APIs through a clean adapter interface in `src/server/providers/`.

## Provider Adapter Interface

Defined in `src/server/providers/types.ts`:

```ts
export interface SocialProviderAdapter {
  readonly provider: SocialProviderId;
  publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
  ): Promise<PublishPostResult>;
  validateContent(
    content: string,
    media: PublishMediaAttachment[],
  ): ValidationResult;
  getCharacterLimit(): number;
}
```

Shared platform specs and validation rules live in `src/shared/providers.ts` so both the browser composer previews and the server dispatch engine enforce the exact same limits.

## Mock / Dry-Run Adapter

By default, `getProviderAdapter()` returns `MockSocialProviderAdapter` (`src/server/providers/mock.ts`). It validates content rules, returns deterministic mock external IDs/URLs, and lets you test failure handling and retries in two ways:

1. Toggle **Simulate fail** on any channel in `/channels`.
2. Include the marker `[FAIL_MOCK]` anywhere in a post's text.

## Optional Live Credentials

All social credentials are declared as optional `features` in `everyapp.config.ts` so the app runs immediately without blocking on setup.

- **Local development:** Copy `.dev.vars.example` to `.dev.vars` and fill in the keys you want to test.
- **Production (after deploy):** Run `everyapp configure open-herald` to enter values securely at hidden prompts.

| Platform | Feature ID | Secret / Setting Keys |
| --- | --- | --- |
| X (Twitter) | `x` | `X_CLIENT_ID`, `X_CLIENT_SECRET` |
| LinkedIn | `linkedin` | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` |
| Threads | `threads` | `THREADS_APP_ID`, `THREADS_APP_SECRET` |
| Bluesky | `bluesky` | `BLUESKY_SERVICE_URL` (default `https://bsky.social`), `BLUESKY_APP_PASSWORD` |
| Mastodon | `mastodon` | `MASTODON_INSTANCE_URL`, `MASTODON_CLIENT_ID`, `MASTODON_CLIENT_SECRET` |
| Instagram | `instagram` | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` |
| Facebook | `facebook` | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| TikTok | `tiktok` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` |
| YouTube | `youtube` | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` |
| Pinterest | `pinterest` | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` |
| Reddit | `reddit` | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` |
| Discord | `discord` | `DISCORD_WEBHOOK_URL` |
| Slack | `slack` | `SLACK_BOT_TOKEN` |

## Optional AI Features

OpenHerald does not store provider AI keys directly. To add optional AI drafting or caption adaptation later, route requests through your EveryApp Gateway:

```bash
everyapp provider add <provider>
```
