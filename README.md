# OpenHerald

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
- **Easy to fork and extend** with a clean `SocialProviderAdapter` interface.

## Core Workflows

- **Content Calendar & Queue** — Month/week calendar and filterable list view with quick rescheduling, publish now, duplicate, move to draft, and retry.
- **Multi-Channel Composer & R2 Media Library** — Single-post or thread/carousel authoring, per-channel overrides, live character counters, MIME/size-validated R2 uploads, and live platform preview cards.
- **Connected Channels** — Manage accounts across 13 platforms with built-in Mock/Dry-Run mode and simulated failure toggles.
- **Idempotent Dispatch Engine** — Cloudflare Cron Trigger (`*/5 * * * *`) + manual "Run Dispatch Now" control using atomic `scheduled -> publishing` claims.
- **Activity & Dispatch Log** — Overview metrics, publish history, dispatch latencies, sanitized error messages, and one-click retries.

<img width="100%" alt="OpenHerald Composer with live platform previews" src="docs/screenshots/composer.png" />

<img width="100%" alt="OpenHerald Connected Channels" src="docs/screenshots/channels.png" />

<img width="100%" alt="OpenHerald Activity and Dispatch Log" src="docs/screenshots/activity.png" />

## Supported Platforms

OpenHerald includes specs, validation rules, live preview cards, and optional credential declarations in `everyapp.config.ts` for **13 platforms**:

| Platform | ID | Char Limit | Max Media / Item | Max Thread Items | Media Required |
| --- | --- | ---: | ---: | ---: | --- |
| X (Twitter) | `x` | 280 | 4 | 25 | No |
| Bluesky | `bluesky` | 300 | 4 | 25 | No |
| Threads | `threads` | 500 | 10 | 20 | No |
| Mastodon | `mastodon` | 500 | 4 | 20 | No |
| Pinterest | `pinterest` | 500 | 1 | 1 | Yes |
| Discord | `discord` | 2,000 | 10 | 1 | No |
| Instagram | `instagram` | 2,200 | 10 | 1 | Yes |
| TikTok | `tiktok` | 2,200 | 10 | 1 | Yes |
| LinkedIn | `linkedin` | 3,000 | 9 | 1 | No |
| Slack | `slack` | 4,000 | 10 | 1 | No |
| YouTube | `youtube` | 5,000 | 1 | 1 | Yes |
| Reddit | `reddit` | 40,000 | 20 | 1 | No |
| Facebook | `facebook` | 63,206 | 10 | 1 | No |

All 13 platforms currently run on the **Mock/Dry-Run adapter** so scheduling, validation, dispatching, and error recovery work end-to-end without API keys. See [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) for credential setup and the adapter interface.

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

OpenHerald works immediately with the Mock/Dry-Run adapter. When configuring live social API keys after deploy, run:

```bash
everyapp configure open-herald
```

See [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) for all environment/secret names and local `.dev.vars` setup.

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

- Live OAuth callback handlers, encrypted token storage, and token refresh flows.
- Native HTTP publish adapters starting with Bluesky (AT Protocol), Mastodon, Discord webhooks, Slack bot tokens, and X/LinkedIn/Meta/YouTube/TikTok APIs.
- AI caption adaptation routed through the EveryApp Gateway (`everyapp provider add <provider>`).
- Recurring post queues and optimal posting time slots.

## Contributing

Open an issue describing the bug, platform adapter, or workflow you'd like to improve. Pull requests should pass `pnpm types:check`, `pnpm test`, and `pnpm run build`.
