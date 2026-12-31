import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as dispatch from "@/server/dispatch";

const publishNowInput = z
  .object({
    id: z.string().uuid(),
    trigger: z.enum(["publish_now", "retry"]).default("publish_now"),
  })
  .strict();

function runtimeFromEnv() {
  return {
    env: env as unknown as Record<string, unknown>,
    mediaBucket: env.MEDIA,
    isBackground: false,
  };
}

export const getOverviewMetrics = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => dispatch.getOverviewMetrics(context.user.orgId));

export const getDispatchLogs = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => dispatch.listDispatchLogs(context.user.orgId, 100));

export const runDispatchNow = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .handler(({ context }) =>
    dispatch.dispatchDuePosts({
      orgId: context.user.orgId,
      trigger: "manual",
      runtime: runtimeFromEnv(),
    }),
  );

export const publishPostNow = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => publishNowInput.parse(data))
  .handler(({ data, context }) =>
    dispatch.publishPostNow(
      context.user.orgId,
      data.id,
      data.trigger,
      runtimeFromEnv(),
    ),
  );
