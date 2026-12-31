import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { dispatchDuePosts } from "./server/dispatch";
import { tools } from "./tools";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401), and serves the tools.
const appHandler = everyApp<Env>(async (request) => tanstackEntry.fetch(request), {
  tools,
});

export default {
  ...appHandler,
  scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(
      dispatchDuePosts({
        trigger: "cron",
        runtime: {
          env: env as unknown as Record<string, unknown>,
          mediaBucket: env.MEDIA,
          isBackground: true,
        },
      }).catch((err) => {
        console.error(
          JSON.stringify({
            event: "open_herald_cron_dispatch_error",
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }),
    );
  },
};
