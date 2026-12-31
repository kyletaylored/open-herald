import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { ChannelSummary } from "@/server/channels";
import type { MediaAssetSummary } from "@/server/media";
import {
  PROVIDER_SPECS,
  validateProviderContent,
} from "@/shared/providers";
import { ProviderBadge } from "./ProviderBadge";

export interface PreviewItem {
  content: string;
  mediaIds: string[];
}

export function PlatformPreview({
  channel,
  items,
  overrideContent,
  mediaMap,
}: {
  channel: ChannelSummary;
  items: PreviewItem[];
  overrideContent?: string;
  mediaMap: Map<string, MediaAssetSummary>;
}) {
  const spec = PROVIDER_SPECS[channel.provider];
  const effectiveItems = items.map((item, idx) => ({
    content: idx === 0 && overrideContent?.trim() ? overrideContent : item.content,
    mediaIds: item.mediaIds,
  }));
  const validation = validateProviderContent(channel.provider, effectiveItems);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <ProviderBadge provider={channel.provider} compact />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">{channel.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {channel.handle}
            </p>
          </div>
        </div>
        <span
          className={
            validation.valid
              ? "inline-flex items-center gap-1 text-[11px] text-muted-foreground"
              : "inline-flex items-center gap-1 text-[11px] text-destructive"
          }
        >
          {validation.valid ? (
            <CheckCircle2 className="size-3.5" />
          ) : (
            <AlertCircle className="size-3.5" />
          )}
          {effectiveItems[0]?.content.length ?? 0}/{spec.characterLimit}
        </span>
      </div>

      <div className="divide-y divide-border p-3.5">
        {effectiveItems.map((item, idx) => (
          <div
            key={idx}
            className={idx > 0 ? "mt-3 space-y-2 pt-3" : "space-y-2"}
          >
            {effectiveItems.length > 1 && (
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Post {idx + 1} / {effectiveItems.length}
              </p>
            )}
            <p className="whitespace-pre-wrap break-words text-sm">
              {item.content || (
                <span className="italic text-muted-foreground">
                  Start typing to preview...
                </span>
              )}
            </p>
            {item.mediaIds.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5">
                {item.mediaIds.map((mid) => {
                  const asset = mediaMap.get(mid);
                  if (!asset) return null;
                  if (asset.mimeType.startsWith("video/")) {
                    return (
                      <div
                        key={mid}
                        className="flex h-24 items-center justify-center rounded-md border border-border bg-muted text-xs text-muted-foreground"
                      >
                        Video: {asset.filename}
                      </div>
                    );
                  }
                  return (
                    <img
                      key={mid}
                      src={asset.url}
                      alt={asset.altText ?? asset.filename}
                      className="h-24 w-full rounded-md border border-border object-cover"
                    />
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {(validation.errors.length > 0 || validation.warnings.length > 0) && (
        <div className="space-y-1 border-t border-border bg-muted/20 px-3.5 py-2 text-[11px]">
          {validation.errors.map((err, i) => (
            <p key={i} className="text-destructive">
              {err}
            </p>
          ))}
          {validation.warnings.map((warn, i) => (
            <p key={i} className="text-muted-foreground">
              {warn}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
