import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { adaptCaptionForPlatform, adaptCaptionInput } from "@/server/ai";

export const adaptCaption = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => adaptCaptionInput.parse(data))
  .handler(({ data }) =>
    adaptCaptionForPlatform(data, {
      env: env as unknown as Record<string, unknown>,
    }),
  );
