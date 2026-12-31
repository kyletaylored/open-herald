import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { createMediaAssetRecord } from "@/server/media";
import {
  extensionForMimeType,
  getMaxBytesForMimeType,
  isAllowedMediaMimeType,
  sanitizeFilename,
} from "@/shared/media";

export const Route = createFileRoute("/api/media/upload")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        let formData: FormData;
        try {
          formData = await request.formData();
        } catch {
          return Response.json(
            { error: "Expected multipart/form-data upload." },
            { status: 400 },
          );
        }

        const file = formData.get("file");
        if (!(file instanceof File)) {
          return Response.json(
            { error: "Missing 'file' field in upload." },
            { status: 400 },
          );
        }

        if (!isAllowedMediaMimeType(file.type)) {
          return Response.json(
            {
              error: `Unsupported file type "${file.type || "unknown"}". Allowed: JPEG, PNG, WebP, GIF, MP4.`,
            },
            { status: 400 },
          );
        }

        const maxBytes = getMaxBytesForMimeType(file.type);
        if (file.size <= 0 || file.size > maxBytes) {
          return Response.json(
            {
              error: `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`,
            },
            { status: 400 },
          );
        }

        const altRaw = formData.get("altText");
        const altText =
          typeof altRaw === "string" ? altRaw.trim().slice(0, 300) || null : null;

        const id = crypto.randomUUID();
        const ext = extensionForMimeType(file.type);
        const r2Key = `${user.orgId}/${id}.${ext}`;
        const safeName = sanitizeFilename(file.name);

        const body = await file.arrayBuffer();
        await env.MEDIA.put(r2Key, body, {
          httpMetadata: {
            contentType: file.type,
          },
          customMetadata: {
            orgId: user.orgId,
            filename: safeName,
          },
        });

        const asset = await createMediaAssetRecord(user.orgId, user.id, {
          id,
          r2Key,
          filename: safeName,
          mimeType: file.type,
          sizeBytes: file.size,
          altText,
        });

        return Response.json(asset, { status: 201 });
      },
    },
  },
});
