# Social Providers & 3-Tier Architecture

OpenHerald decouples the composer, calendar, and dispatch engine from platform authentication using a unified `SocialProviderAdapter` contract in `src/server/providers/types.ts`:

```ts
export interface SocialProviderAdapter {
  readonly provider: SocialProviderId;
  readonly tier: ProviderAuthTier;
  getCapabilities(): ProviderCapabilities;
  getCharacterLimit(): number;
  validateContent(payload: PublishPostPayload): ValidationResult;
  publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
    runtime?: ProviderRuntimeContext,
  ): Promise<PublishPostResult>;
  checkConnectionHealth(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<ConnectionHealthResult>;
}
```

## Tier 0 — Mock / Dry-Run (Default)

- Enabled by default for all 13 platforms so `pnpm dev` and tests work with zero external credentials.
- Toggle **Simulate fail** on any channel or include `[FAIL_MOCK]` in a post to exercise retry flows and sanitized error logging.

## Tier 1 — Token / App Password Channels

Implemented for low-friction direct publishing with full R2 media upload support:

- **Bluesky** (`src/server/providers/bluesky.ts`): AT Protocol `createSession` + `uploadBlob` (R2 images) + `createRecord` (single posts & threaded replies). Default PDS: `https://bsky.social` (`BLUESKY_SERVICE_URL`).
- **Mastodon** (`src/server/providers/mastodon.ts`): Instance URL + access token, `POST /api/v2/media` (R2 media with alt text) + `POST /api/v1/statuses` (single posts & threads).
- **Discord** (`src/server/providers/discord.ts`): Strictly validated Discord webhook URL (`discord.com` / `ptb.discord.com` / `canary.discord.com` / `discordapp.com`), encrypted at rest with AES-256-GCM, supporting JSON text posts and R2 `multipart/form-data` media uploads.

**Security:**
- User-supplied instance URLs are validated with `assertSafePublicHttpsUrl()` (`src/server/providers/security.ts`), blocking `http://`, embedded credentials, `localhost`, `.local`/`.internal`, and private/link-local/metadata IP ranges.
- Per-channel app passwords and access tokens are encrypted at rest with **AES-256-GCM** using `OPEN_HERALD_CREDENTIAL_KEY` (auto-generated on deploy via `generate: true` in `everyapp.config.ts`) and are never returned in API responses.

## Tier 2 — EveryApp Gateway / Composio OAuth Brokers

Implemented in `src/server/providers/gateway-oauth.ts` for:

- **X** via EveryApp preset `x-oauth` (`tweet.read`, `tweet.write`, `users.read`, `offline.access`)
- **Slack** via EveryApp preset `slack` (`chat:write`, `channels:read`; supports both Gateway OAuth and Composio)

OpenHerald stores only the Gateway provider reference and owner user ID — never raw OAuth client secrets or refresh tokens. When the Gateway returns `409 integration_not_connected`, OpenHerald marks the channel `needs_reconnect` and surfaces a **Reconnect via Gateway** action on `/channels`.

Setup commands:

```bash
# Gateway OAuth client setup
everyapp provider add x-oauth
everyapp provider add slack

# Optional: enable Composio broker (supports Slack and other presets)
everyapp workspace composio on
```

## Tier 3 — Direct Native OAuth Stubs (Extensible Hook)

Direct native OAuth adapters for platforms requiring full app review (LinkedIn, Threads, Instagram, Facebook, TikTok, YouTube, Pinterest, Reddit, Discord) are stubbed cleanly via:

- `src/server/providers/native-oauth-stub.ts`
- `src/routes/api/oauth/$provider/callback.ts` (private route behind Gateway auth, returning HTTP `501` until implemented)

## Configuration Summary

Copy `.dev.vars.example` to `.dev.vars` for local development, or run `everyapp configure open-herald` after deploying.

| Variable | Tier | Purpose |
| --- | --- | --- |
| `OPEN_HERALD_CREDENTIAL_KEY` | Tier 1 | AES-256-GCM key for encrypted channel secrets (auto-generated on deploy) |
| `BLUESKY_SERVICE_URL` | Tier 1 | Default Bluesky PDS URL (`https://bsky.social`) |
| `MASTODON_INSTANCE_URL` | Tier 1 | Optional default Mastodon instance URL |
| `X_OAUTH_ACCESS_TOKEN` | Tier 2 (dev) | Local `everyapp dev` stand-in token for `x-oauth` |
| `SLACK_ACCESS_TOKEN` | Tier 2 (dev) | Local `everyapp dev` stand-in token for `slack` |

For optional AI drafting features, route through the EveryApp Gateway via `everyapp provider add <provider>`.
