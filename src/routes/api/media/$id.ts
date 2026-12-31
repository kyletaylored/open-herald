import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { getMediaAsset } from "@/server/media";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/api/media/$id")({
  server: {
    handlers: {
      GET: async ({
        request,
        params,
      }: {
        request: Request;
        params: { id: string };
      }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (!UUID_RE.test(params.id)) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }

        const asset = await getMediaAsset(user.orgId, params.id);
        if (!asset) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }

        const object = await env.MEDIA.get(asset.r2Key);
        if (!object) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }

        const headers = new Headers();
        headers.set(
          "Content-Type",
          object.httpMetadata?.contentType ?? asset.mimeType,
        );
        headers.set("Content-Length", String(object.size));
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Cache-Control", "private, max-age=3600");
        headers.set(
          "Content-Disposition",
          `inline; filename="${asset.filename.replace(/"/g, "")}"`,
        );

        return new Response(object.body, { headers });
      },
    },
  },
});
