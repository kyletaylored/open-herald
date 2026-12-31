# Local Development

## Prerequisites

- `node` (v22+)
- `pnpm`
- `everyapp` CLI (`npm install -g everyapp`)

## Running Locally

```bash
pnpm install
pnpm dev
```

`everyapp dev` starts the TanStack Start dev server behind a local dev Gateway at `http://open-herald.localhost:8787`. You are automatically signed in as `dev@everyapp.localhost` in `dev-org`. Local D1 and R2 state live under `.cloudflare/state`.

To trigger the scheduled cron dispatch locally:

```bash
curl -X POST http://open-herald.localhost:8787/__everyapp/cron -d "*/5 * * * *"
```

To use optional local provider variables, copy `.dev.vars.example` to `.dev.vars` (gitignored).

## Architecture & Cloudflare Bindings

| Resource | Binding / Config | Purpose |
| --- | --- | --- |
| D1 Database | `env.DB` (`everyapp.config.ts`) | Stores `channels`, `posts`, `post_items`, `post_targets`, `media_assets`, and `dispatch_logs`. |
| R2 Bucket | `env.MEDIA` (`everyapp.config.ts`) | Stores uploaded images (`<= 10 MB`) and MP4 videos (`<= 25 MB`) under `<orgId>/<id>.<ext>`. |
| Cron Trigger | `*/5 * * * *` (`cloudflare.config.ts`) | Calls `dispatchDuePosts({ trigger: "cron" })` in `src/entry.worker.ts`. |
| Gateway Capability | `members` (`read`) | Reads workspace members with access to OpenHerald. |

### Database Schema & Migrations

Schema definitions live in `src/db/schema.ts` and migrations in `drizzle/`:

- `channels` — indexed on `(org_id, status)`. `credentials_encrypted` is never projected in API responses.
- `posts` — indexed on `(org_id, status, scheduled_at)`.
- `post_items` — ordered thread/carousel items linked to `posts`.
- `post_targets` — per-channel targeting, content overrides, external ID/URL, and retry count.
- `media_assets` — R2 object metadata scoped by `org_id`.
- `dispatch_logs` — audit trail with trigger source, latency, status, and redacted error message.

Generate a migration after changing `src/db/schema.ts`:

```bash
pnpm run db:generate
```

### Security & Multi-Tenancy

- Zero `public` routes in `everyapp.config.ts`: every request requires a verified EveryApp Gateway identity token.
- All database queries and server functions (`ensureUserMiddleware`) filter by `context.user.orgId`.
- R2 uploads (`POST /api/media/upload`) validate MIME type and file size; downloads (`GET /api/media/$id`) verify org ownership and return `X-Content-Type-Options: nosniff` and `Cache-Control: private, max-age=3600`.
- Error messages stored in `posts.last_error`, `post_targets.error_message`, and `dispatch_logs.error_message` redact bearer tokens, API keys, secrets, and stack traces.

## Testing & Verification

```bash
pnpm types:check   # cf workers types && tsc --noEmit
pnpm test          # Vitest (providers, multi-tenancy, dispatch idempotency, MCP tools)
pnpm run build     # Vite client + SSR Worker build
```

## Packaging a Release

```bash
# Produce everyapp-release.tar.gz for GitHub releases
everyapp release
```

Once attached to a public GitHub release, anyone can install it with:

```bash
everyapp install https://github.com/kyletaylored/open-herald
```
