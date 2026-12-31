import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as media from "@/server/media";

export const getMediaAssets = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => media.listMediaAssets(context.user.orgId));

export const deleteMediaAsset = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => media.deleteMediaInput.parse(data))
  .handler(({ data, context }) =>
    media.deleteMediaAsset(context.user.orgId, data.id, env.MEDIA),
  );
