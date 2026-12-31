<p align="center">
  <img src="docs/images/openherald-banner.svg" alt="OpenHerald — Open-source social media scheduler and content calendar on Cloudflare" width="100%" />
</p>

> Open-source social media scheduler and content calendar on Cloudflare

OpenHerald is a private, self-hosted social publishing app built natively on [EveryApp](https://everyapp.com). If SaaS scheduling tools charge too much per channel or lock your workflow into someone else's cloud, OpenHerald runs entirely on your own Cloudflare account with D1, R2, and Cron Triggers.

> All-in-one social publishing workspace for you and your AI agent.

Connect with Claude Code, ChatGPT, Codex, or Cursor through your EveryApp Gateway's MCP endpoint to list channels, draft posts, schedule updates, and trigger dispatches.

<img width="100%" alt="OpenHerald Content Calendar" src="docs/screenshots/calendar.png" />

## Why use OpenHerald?

- **Built-in MCP tools** for AI agents (read channels/posts, draft, schedule, dispatch, delete).
- **Focused, fast UI** built with TanStack Start, React 19, Tailwind CSS v4, and Base UI primitives.
- **No per-seat or per-channel subscriptions** — runs on your Cloudflare account behind your EveryApp Gateway.
- **Strict multi-tenant isolation** — zero public routes, org-scoped D1 queries and R2 keys, redacted error logs, and no leaked credentials.
- **3-tier provider architecture** — start instantly with Mock/Dry-Run, connect direct token channels (Bluesky, Mastodon), or broker OAuth through your EveryApp Gateway / Composio.

## Core Workflows

- **Content Calendar & Queue** — Month/week calendar and filterable list view with quick rescheduling, publish now, duplicate, move to draft, and retry.
- **Multi-Channel Composer & R2 Media Library** — Single-post or thread/carousel authoring, per-channel overrides, live character counters, MIME/size-validated R2 uploads, and live platform preview cards.
- **Connected Channels (3-Tier Auth)** — Manage accounts across 13 platforms with Tier 0 Mock/Dry-Run, Tier 1 encrypted Token/App Password, Tier 2 EveryApp Gateway / Composio OAuth, and per-channel **Check Health** verification.
- **Idempotent Dispatch Engine** — Cloudflare Cron Trigger (`*/5 * * * *`) + manual "Run Dispatch Now" control using atomic `scheduled -> publishing` claims.
- **Activity & Dispatch Log** — Overview metrics, publish history, dispatch latencies, sanitized error messages, and one-click retries.

<img width="100%" alt="OpenHerald Composer with live platform previews" src="docs/screenshots/composer.png" />

<img width="100%" alt="OpenHerald Connected Channels" src="docs/screenshots/channels.png" />

<img width="100%" alt="OpenHerald Activity and Dispatch Log" src="docs/screenshots/activity.png" />

## 3-Tier Provider Architecture

OpenHerald separates scheduling, previews, and dispatch from how each social platform authenticates using a single `SocialProviderAdapter` interface (`src/server/providers/types.ts`). Every adapter implements `getCapabilities()`, `validateContent()`, `publishPost()`, and `checkConnectionHealth()`.

| Tier | Auth Model | What It's For |
| --- | --- | --- |
| **Tier 0 — Mock / Dry-Run** | None (default) | Enabled by default for all 13 platforms so `pnpm dev`, previews, cron scheduling, and tests work with zero external keys. Toggle **Simulate fail** or add `[FAIL_MOCK]` in a post to test retry flows and sanitized error logs. |
| **Tier 1 — Direct Token / App Password** | Encrypted secret in D1 | Low-friction live publishing for **Bluesky** (AT Protocol handle + app password), **Mastodon** (instance URL + access token), and **Discord** (validated webhook URL), including real **R2 media uploads** and thread chaining where supported. Instance/webhook URLs are validated against SSRF rules (public HTTPS only), and secrets are encrypted at rest with **AES-256-GCM** using `OPEN_HERALD_CREDENTIAL_KEY`. |
| **Tier 2 — EveryApp Gateway / Composio OAuth** | Brokered by Gateway | Uses EveryApp's built-in OAuth broker (`integrationFetch()`, `integrationStatus()`, `connectUrl()`) for **X** (`x-oauth`) and **Slack** (`slack`, which also works via Composio). Zero raw OAuth client secrets or refresh tokens are stored in OpenHerald's database. UI tracks **Connected via Gateway**, **Needs Reconnect**, and **Disconnected** states. |
| **Tier 3 — Direct Native OAuth 2.0** | Encrypted token bundle in D1 | Full OAuth 2.0 PKCE + encrypted state flow (`/api/oauth/:provider/start` & `/callback`), automatic token refresh, and live HTTP publish adapters for **LinkedIn**, **Threads**, **Instagram**, **Facebook**, **YouTube**, **TikTok**, **Pinterest**, and **Reddit**. |

## Supported Platforms

OpenHerald includes specs, validation rules, live preview cards, and optional credential declarations in `everyapp.config.ts` for **13 platforms**:

| Platform | ID | Char Limit | Max Media / Item | Max Thread Items | Media Required | Live Adapter Tier |
| --- | --- | ---: | ---: | ---: | --- | --- |
| X (Twitter) | `x` | 280 | 4 | 25 | No | Tier 2 (`x-oauth`) + Tier 0 |
| Bluesky | `bluesky` | 300 | 4 | 25 | No | Tier 1 (Token) + Tier 0 |
| Threads | `threads` | 500 | 10 | 20 | No | Tier 3 (OAuth) + Tier 0 |
| Mastodon | `mastodon` | 500 | 4 | 20 | No | Tier 1 (Token) + Tier 0 |
| Pinterest | `pinterest` | 500 | 1 | 1 | Yes | Tier 3 (OAuth) + Tier 0 |
| Discord | `discord` | 2,000 | 10 | 1 | No | Tier 1 (Webhook) + Tier 0 |
| Instagram | `instagram` | 2,200 | 10 | 1 | Yes | Tier 3 (OAuth) + Tier 0 |
| TikTok | `tiktok` | 2,200 | 10 | 1 | Yes | Tier 3 (OAuth) + Tier 0 |
| LinkedIn | `linkedin` | 3,000 | 9 | 1 | No | Tier 3 (OAuth) + Tier 0 |
| Slack | `slack` | 4,000 | 10 | 1 | No | Tier 2 (`slack` / Composio) + Tier 0 |
| YouTube | `youtube` | 5,000 | 1 | 1 | Yes | Tier 3 (OAuth) + Tier 0 |
| Reddit | `reddit` | 40,000 | 20 | 1 | No | Tier 3 (OAuth) + Tier 0 |
| Facebook | `facebook` | 63,206 | 10 | 1 | No | Tier 3 (OAuth) + Tier 0 |

See [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) for full adapter details and local `.dev.vars` keys.

## OpenHerald MCP Tools

Your EveryApp Gateway automatically serves OpenHerald's tools at `https://<your-gateway>/mcp`:

| Tool | Risk | Description |
| --- | --- | --- |
| `list_channels` | `read` | List connected social channels in the organization. |
| `list_posts` | `read` | List posts with optional status, channel, and search filters. |
| `create_draft_post` | `write` | Create a draft post targeting one or more channels. |
| `schedule_post` | `write` | Schedule a post for a UTC ISO-8601 timestamp. |
| `run_dispatch` | `write` | Run the due-post dispatch engine immediately. |
| `delete_post` | `write` (`destructive`) | Permanently delete a post. |
| `list_schedule_slots` | `read` | List recurring weekly posting time slots for the organization. |
| `get_next_open_slot` | `read` | Calculate the next open UTC posting slot for the org or a channel. |

## Self-Hosting

### Recommended: EveryApp

Install on any EveryApp Gateway running in your Cloudflare account:

```bash
npm install -g everyapp
everyapp setup --domain apps.yourcompany.com
everyapp install https://github.com/kyletaylored/open-herald
```

To deploy directly from a local checkout:

```bash
pnpm install
pnpm run deploy
```

### Provider Credentials

OpenHerald runs immediately with Tier 0 Mock/Dry-Run channels. To enable live publishing:

```bash
# Auto-generates OPEN_HERALD_CREDENTIAL_KEY (AES-256-GCM key for Tier 1 Bluesky/Mastodon secrets)
# and lets you configure optional app settings/secrets
everyapp configure open-herald

# Enable Tier 2 Gateway-brokered OAuth for X and Slack
everyapp provider add x-oauth
everyapp provider add slack

# Optional: enable Composio broker on your Gateway (supports Slack without registering an OAuth app)
everyapp workspace composio on
```

For local development, copy `.dev.vars.example` to `.dev.vars`. See [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) for every variable and its purpose.

## Local Development

```bash
pnpm install
pnpm dev            # Starts http://open-herald.localhost:8787
pnpm types:check    # Worker types + TypeScript check
pnpm test           # Vitest unit & tenant-isolation tests
pnpm run build      # Client + Worker bundle build
```

See [`docs/LOCAL_DEVELOPMENT.md`](./docs/LOCAL_DEVELOPMENT.md) for architecture details, Cloudflare bindings, database migrations, and release packaging.

## Roadmap

All core MVP and v1 roadmap items tracked in [GitHub Issues](https://github.com/kyletaylored/open-herald/issues) are complete:
- Tier 0 (Mock), Tier 1 (Bluesky, Mastodon, Discord), Tier 2 (X & Slack via Gateway OAuth / Composio), and Tier 3 (LinkedIn, Threads, Instagram, Facebook, YouTube, TikTok, Pinterest, Reddit direct OAuth 2.0 + token refresh).
- Gateway-routed AI caption adaptation (`openrouter` via EveryApp Gateway).
- Recurring weekly posting time slots (`schedule_slots`) and one-click "Add to Next Slot" queuing.

## Contributing

Open an issue describing the bug, platform adapter, or workflow you'd like to improve. Pull requests should pass `pnpm types:check`, `pnpm test`, and `pnpm run build`.
