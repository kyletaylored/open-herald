import { Paperclip, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/client/components/ui/button";
import type { MediaAssetSummary } from "@/server/media";
import {
  ALLOWED_MEDIA_MIME_TYPES,
  formatBytes,
} from "@/shared/media";

export function MediaUploader({
  assets,
  selectedIds,
  onToggleSelect,
  onUploaded,
  onDeleteAsset,
}: {
  assets: MediaAssetSummary[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onUploaded: (asset: MediaAssetSummary) => void;
  onDeleteAsset: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: form,
        });
        const body = (await res.json()) as MediaAssetSummary & { error?: string };
        if (!res.ok) {
          throw new Error(body.error ?? `Upload failed (${res.status})`);
        }
        onUploaded(body);
        toast.success(`Uploaded ${body.filename}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">Media Library (R2)</h3>
          <p className="text-xs text-muted-foreground">
            JPEG, PNG, WebP, GIF (max 10 MB) or MP4 (max 25 MB).
          </p>
        </div>
        <div>
          <input
            ref={inputRef}
            type="file"
            accept={ALLOWED_MEDIA_MIME_TYPES.join(",")}
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-3.5" />
            {uploading ? "Uploading..." : "Upload Media"}
          </Button>
        </div>
      </div>

      {assets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
          No media uploaded yet.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {assets.map((asset) => {
            const attached = selectedIds.includes(asset.id);
            return (
              <div
                key={asset.id}
                className={`overflow-hidden rounded-lg border ${
                  attached ? "border-primary ring-1 ring-primary" : "border-border"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSelect(asset.id)}
                  className="block w-full text-left"
                >
                  {asset.mimeType.startsWith("video/") ? (
                    <div className="flex h-20 items-center justify-center bg-muted text-xs text-muted-foreground">
                      MP4
                    </div>
                  ) : (
                    <img
                      src={asset.url}
                      alt={asset.altText ?? asset.filename}
                      className="h-20 w-full object-cover"
                    />
                  )}
                </button>
                <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium">
                      {asset.filename}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {formatBytes(asset.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant={attached ? "default" : "ghost"}
                      size="icon-xs"
                      aria-label={attached ? "Detach media" : "Attach media"}
                      onClick={() => onToggleSelect(asset.id)}
                    >
                      <Paperclip className="size-3" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete ${asset.filename}`}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => onDeleteAsset(asset.id)}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
