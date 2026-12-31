import {
  Link,
  createFileRoute,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import {
  CalendarClock,
  Clock,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { MediaUploader } from "@/client/components/openherald/MediaUploader";
import { PlatformPreview } from "@/client/components/openherald/PlatformPreview";
import { ProviderBadge } from "@/client/components/openherald/ProviderBadge";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Textarea } from "@/client/components/ui/textarea";
import type { MediaAssetSummary } from "@/server/media";
import { adaptCaption } from "@/serverFunctions/ai";
import { getChannels } from "@/serverFunctions/channels";
import { publishPostNow } from "@/serverFunctions/dispatch";
import { deleteMediaAsset, getMediaAssets } from "@/serverFunctions/media";
import { getPost, savePost } from "@/serverFunctions/posts";
import { getNextOpenSlot } from "@/serverFunctions/scheduleSlots";
import {
  PROVIDER_SPECS,
  validateProviderContent,
} from "@/shared/providers";

const composerSearchSchema = z.object({
  postId: z.string().uuid().optional(),
});

function defaultLocalSchedule(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isoToLocalInput(iso: string | null): string {
  if (!iso) return defaultLocalSchedule();
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const Route = createFileRoute("/composer")({
  validateSearch: (search) => composerSearchSchema.parse(search),
  loaderDeps: ({ search }) => ({ postId: search.postId }),
  loader: async ({ deps }) => {
    const [channels, mediaAssets, existingPost] = await Promise.all([
      getChannels(),
      getMediaAssets(),
      deps.postId ? getPost({ data: { id: deps.postId } }) : Promise.resolve(null),
    ]);
    return { channels, mediaAssets, existingPost };
  },
  head: () => ({ meta: [{ title: "Composer · OpenHerald" }] }),
  component: ComposerPage,
});

interface ComposerItem {
  content: string;
  mediaIds: string[];
}

function ComposerPage() {
  const { channels, mediaAssets: initialAssets, existingPost } =
    Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();

  const [title, setTitle] = useState(existingPost?.title ?? "");
  const [items, setItems] = useState<ComposerItem[]>(
    existingPost && existingPost.items.length > 0
      ? existingPost.items.map((item) => ({
          content: item.content,
          mediaIds: item.mediaIds,
        }))
      : [{ content: "", mediaIds: [] }],
  );
  const [activeItemIndex, setActiveItemIndex] = useState(0);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>(
    existingPost
      ? existingPost.targets.map((t) => t.channelId)
      : channels.filter((c) => c.status === "active").map((c) => c.id),
  );
  const [overrides, setOverrides] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (existingPost) {
      for (const target of existingPost.targets) {
        if (target.overrideContent) {
          initial[target.channelId] = target.overrideContent;
        }
      }
    }
    return initial;
  });
  const [scheduledLocal, setScheduledLocal] = useState(
    isoToLocalInput(existingPost?.scheduledAt ?? null),
  );
  const [mediaAssets, setMediaAssets] =
    useState<MediaAssetSummary[]>(initialAssets);
  const [saving, setSaving] = useState(false);
  const [adaptingId, setAdaptingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaMap = useMemo(
    () => new Map(mediaAssets.map((a) => [a.id, a])),
    [mediaAssets],
  );

  const selectedChannels = useMemo(
    () => channels.filter((c) => selectedChannelIds.includes(c.id)),
    [channels, selectedChannelIds],
  );

  const activeItem = items[activeItemIndex] ?? items[0]!;

  function updateItemContent(idx: number, content: string) {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, content } : item)),
    );
  }

  function toggleMediaOnActiveItem(mediaId: string) {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== activeItemIndex) return item;
        const exists = item.mediaIds.includes(mediaId);
        return {
          ...item,
          mediaIds: exists
            ? item.mediaIds.filter((id) => id !== mediaId)
            : [...item.mediaIds, mediaId],
        };
      }),
    );
  }

  function addThreadItem() {
    setItems((prev) => {
      const next = [...prev, { content: "", mediaIds: [] }];
      setActiveItemIndex(next.length - 1);
      return next;
    });
  }

  function removeThreadItem(idx: number) {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setActiveItemIndex((prev) => Math.max(0, Math.min(prev, items.length - 2)));
  }

  function toggleChannel(channelId: string) {
    setSelectedChannelIds((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId],
    );
  }

  async function handleAddToNextSlot() {
    setError(null);
    if (selectedChannelIds.length === 0) {
      setError("Select at least one target channel.");
      return;
    }
    setSaving(true);
    try {
      const slot = await getNextOpenSlot({
        data: {
          channelId:
            selectedChannelIds.length === 1 ? selectedChannelIds[0] : null,
        },
      });
      if (!slot) {
        setError(
          "No enabled posting time slots configured. Add slots on the Channels page first.",
        );
        return;
      }
      await savePost({
        data: {
          id: existingPost?.id,
          title: title.trim() || null,
          status: "scheduled",
          scheduledAt: slot.scheduledAt,
          items,
          targets: selectedChannelIds.map((channelId) => ({
            channelId,
            overrideContent: overrides[channelId]?.trim()
              ? overrides[channelId]
              : null,
          })),
        },
      });
      toast.success(
        `Queued for ${new Date(slot.scheduledAt).toLocaleString()}`,
      );
      await router.invalidate();
      await navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to queue post.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSave(mode: "draft" | "scheduled" | "publish_now") {
    setError(null);
    if (mode !== "draft" && selectedChannelIds.length === 0) {
      setError("Select at least one target channel.");
      return;
    }

    if (mode === "scheduled" && !scheduledLocal) {
      setError("Choose a date and time to schedule this post.");
      return;
    }

    const utcIso =
      mode === "scheduled" && scheduledLocal
        ? new Date(scheduledLocal).toISOString()
        : null;

    setSaving(true);
    try {
      const saved = await savePost({
        data: {
          id: existingPost?.id,
          title: title.trim() || null,
          status: mode === "scheduled" ? "scheduled" : "draft",
          scheduledAt: utcIso,
          items,
          targets: selectedChannelIds.map((channelId) => ({
            channelId,
            overrideContent: overrides[channelId]?.trim()
              ? overrides[channelId]
              : null,
          })),
        },
      });

      if (mode === "publish_now") {
        const result = await publishPostNow({
          data: { id: saved.id, trigger: "publish_now" },
        });
        if (result.status === "published") {
          toast.success("Post published via provider adapter.");
        } else {
          toast.error(
            result.errorMessage ?? "One or more channels failed to publish.",
          );
        }
      } else if (mode === "scheduled") {
        toast.success("Post scheduled.");
      } else {
        toast.success("Draft saved.");
      }

      await router.invalidate();
      await navigate({ to: "/" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save post.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAdaptWithAi(channelId: string, provider: (typeof channels)[number]["provider"]) {
    const baseText = items[0]?.content.trim() ?? "";
    if (!baseText) {
      toast.error("Write a base post first before adapting with AI.");
      return;
    }
    setAdaptingId(channelId);
    try {
      const result = await adaptCaption({
        data: { content: baseText, provider, tone: "engaging" },
      });
      if (result.ok) {
        setOverrides((prev) => ({ ...prev, [channelId]: result.text }));
        toast.success(
          `Adapted for ${PROVIDER_SPECS[provider].label} (${result.text.length}/${result.characterLimit})`,
        );
      } else {
        toast.error(result.setup ?? result.error);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI adaptation failed");
    } finally {
      setAdaptingId(null);
    }
  }

  async function handleDeleteAsset(id: string) {
    try {
      await deleteMediaAsset({ data: { id } });
      setMediaAssets((prev) => prev.filter((a) => a.id !== id));
      setItems((prev) =>
        prev.map((item) => ({
          ...item,
          mediaIds: item.mediaIds.filter((mid) => mid !== id),
        })),
      );
      toast.success("Media deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete media");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title={existingPost ? "Edit Post" : "Compose Post"}
        description="Draft once, customize per channel, attach media from R2, and preview every platform."
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="space-y-1.5">
              <Label htmlFor="post-title">Internal title (optional)</Label>
              <Input
                id="post-title"
                placeholder="e.g. Launch announcement thread"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Post items / Thread</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={addThreadItem}
                >
                  <Plus className="size-3.5" />
                  Add Thread Item
                </Button>
              </div>

              {items.map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => setActiveItemIndex(idx)}
                  className={`space-y-2 rounded-lg border p-3 transition-colors ${
                    activeItemIndex === idx
                      ? "border-primary bg-background"
                      : "border-border bg-muted/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      {items.length > 1
                        ? `Thread item ${idx + 1} of ${items.length}`
                        : "Post content"}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {item.content.length} chars · {item.mediaIds.length}{" "}
                        media
                      </span>
                      {items.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove item ${idx + 1}`}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeThreadItem(idx);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <Textarea
                    rows={idx === 0 ? 5 : 3}
                    placeholder="Write your post... (tip: include [FAIL_MOCK] to test failure handling)"
                    value={item.content}
                    onChange={(e) => updateItemContent(idx, e.target.value)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Target Channels</h2>
                <p className="text-xs text-muted-foreground">
                  Choose where to publish and optionally override the first item
                  per channel.
                </p>
              </div>
              <Button
                variant="outline"
                size="xs"
                render={<Link to="/channels" />}
              >
                Manage Channels
              </Button>
            </div>

            {channels.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                No channels connected yet.{" "}
                <Link to="/channels" className="text-primary underline">
                  Add a mock channel
                </Link>{" "}
                to start scheduling.
              </p>
            ) : (
              <div className="space-y-3">
                {channels.map((channel) => {
                  const checked = selectedChannelIds.includes(channel.id);
                  const overrideText = overrides[channel.id] ?? "";
                  const validation = validateProviderContent(
                    channel.provider,
                    items.map((item, idx) => ({
                      content:
                        idx === 0 && overrideText.trim()
                          ? overrideText
                          : item.content,
                      mediaIds: item.mediaIds,
                    })),
                  );
                  const spec = PROVIDER_SPECS[channel.provider];
                  const firstLen = (
                    overrideText.trim() ? overrideText : items[0]?.content ?? ""
                  ).length;

                  return (
                    <div
                      key={channel.id}
                      className="space-y-2 rounded-lg border border-border p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex cursor-pointer items-center gap-2.5">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleChannel(channel.id)}
                          />
                          <ProviderBadge provider={channel.provider} compact />
                          <span className="text-sm font-medium">
                            {channel.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {channel.handle}
                          </span>
                        </label>
                        <span
                          className={
                            validation.valid
                              ? "font-mono text-[11px] text-muted-foreground"
                              : "font-mono text-[11px] text-destructive"
                          }
                        >
                          {firstLen}/{spec.characterLimit}
                        </span>
                      </div>

                      {checked && (
                        <div className="flex gap-2">
                          <Input
                            placeholder={`Optional override for ${spec.label} (replaces item 1 text)`}
                            value={overrideText}
                            onChange={(e) =>
                              setOverrides((prev) => ({
                                ...prev,
                                [channel.id]: e.target.value,
                              }))
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={adaptingId === channel.id}
                            onClick={() =>
                              void handleAdaptWithAi(
                                channel.id,
                                channel.provider,
                              )
                            }
                          >
                            <Sparkles className="size-3.5" />
                            {adaptingId === channel.id ? "Adapting..." : "Adapt"}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <MediaUploader
            assets={mediaAssets}
            selectedIds={activeItem.mediaIds}
            onToggleSelect={toggleMediaOnActiveItem}
            onUploaded={(asset) => {
              setMediaAssets((prev) => [asset, ...prev]);
              toggleMediaOnActiveItem(asset.id);
            }}
            onDeleteAsset={(id) => void handleDeleteAsset(id)}
          />

          <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="space-y-1.5">
              <Label htmlFor="schedule-time">
                Schedule time (displayed in local timezone, stored in UTC)
              </Label>
              <Input
                id="schedule-time"
                type="datetime-local"
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
                className="max-w-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => void handleSave("draft")}
              >
                <Save className="size-4" />
                Save Draft
              </Button>
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => void handleSave("scheduled")}
              >
                <CalendarClock className="size-4" />
                Schedule Post
              </Button>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => void handleAddToNextSlot()}
              >
                <Clock className="size-4" />
                Add to Next Slot
              </Button>
              <Button
                disabled={saving}
                onClick={() => void handleSave("publish_now")}
              >
                <Send className="size-4" />
                Publish Now
              </Button>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">Live Channel Previews</h2>
            <p className="text-xs text-muted-foreground">
              Preview cards approximate each selected platform with live
              validation.
            </p>
          </div>
          {selectedChannels.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Select one or more target channels to see previews.
            </div>
          ) : (
            <div className="space-y-4">
              {selectedChannels.map((channel) => (
                <PlatformPreview
                  key={channel.id}
                  channel={channel}
                  items={items}
                  overrideContent={overrides[channel.id]}
                  mediaMap={mediaMap}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
