import { Link } from "@tanstack/react-router";
import {
  Copy,
  FileEdit,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import type { ChannelSummary } from "@/server/channels";
import type { PostDTO, PostStatus } from "@/server/posts";
import { ProviderBadge } from "./ProviderBadge";
import { StatusBadge } from "./StatusBadge";

const STATUS_OPTIONS: Array<{ value: "all" | PostStatus; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "scheduled", label: "Scheduled" },
  { value: "publishing", label: "Publishing" },
  { value: "published", label: "Published" },
  { value: "failed", label: "Failed" },
];

export function QueueList({
  posts,
  channels,
  busyId,
  onPublishNow,
  onDuplicate,
  onMoveToDraft,
  onDelete,
}: {
  posts: PostDTO[];
  channels: ChannelSummary[];
  busyId: string | null;
  onPublishNow: (postId: string, trigger?: "publish_now" | "retry") => void;
  onDuplicate: (postId: string) => void;
  onMoveToDraft: (postId: string) => void;
  onDelete: (postId: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<"all" | PostStatus>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((post) => {
      if (statusFilter !== "all" && post.status !== statusFilter) return false;
      if (
        channelFilter !== "all" &&
        !post.targets.some((t) => t.channelId === channelFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          post.title ?? "",
          post.baseContent,
          ...post.items.map((i) => i.content),
          ...post.targets.map((t) => t.channel.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, statusFilter, channelFilter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          placeholder="Search posts..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-card sm:max-w-xs"
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter((v as "all" | PostStatus) ?? "all")}
        >
          <SelectTrigger className="w-full bg-card sm:w-44">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={channelFilter}
          onValueChange={(v) => setChannelFilter(v ?? "all")}
        >
          <SelectTrigger className="w-full bg-card sm:w-52">
            <SelectValue placeholder="Channel" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All channels</SelectItem>
            {channels.map((ch) => (
              <SelectItem key={ch.id} value={ch.id}>
                {ch.name} ({ch.provider})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No posts match your filters.{" "}
          <Link to="/composer" className="text-primary underline">
            Compose a post
          </Link>
          .
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {filtered.map((post) => (
            <li key={post.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={post.status} />
                    {post.targets.map((t) => (
                      <ProviderBadge
                        key={t.id}
                        provider={t.channel.provider}
                        compact
                      />
                    ))}
                    {post.items.length > 1 && (
                      <span className="text-xs text-muted-foreground">
                        {post.items.length}-part thread
                      </span>
                    )}
                  </div>
                  <p className="font-medium">
                    {post.title || "Untitled post"}
                  </p>
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {post.baseContent || "(No text content)"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {post.scheduledAt
                      ? `Scheduled: ${new Date(post.scheduledAt).toLocaleString()}`
                      : post.publishedAt
                        ? `Published: ${new Date(post.publishedAt).toLocaleString()}`
                        : `Updated: ${new Date(post.updatedAt).toLocaleString()}`}
                  </p>
                  {post.lastError && (
                    <p className="text-xs text-destructive">{post.lastError}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="xs"
                    render={
                      <Link to="/composer" search={{ postId: post.id }} />
                    }
                  >
                    <FileEdit className="size-3" />
                    Edit
                  </Button>
                  {post.status === "failed" ? (
                    <Button
                      size="xs"
                      disabled={busyId === post.id}
                      onClick={() => onPublishNow(post.id, "retry")}
                    >
                      <RotateCcw className="size-3" />
                      Retry
                    </Button>
                  ) : (
                    post.status !== "published" &&
                    post.status !== "publishing" && (
                      <Button
                        size="xs"
                        disabled={busyId === post.id}
                        onClick={() => onPublishNow(post.id, "publish_now")}
                      >
                        <Send className="size-3" />
                        Publish Now
                      </Button>
                    )
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={busyId === post.id}
                    onClick={() => onDuplicate(post.id)}
                  >
                    <Copy className="size-3" />
                    Duplicate
                  </Button>
                  {post.status !== "draft" && post.status !== "publishing" && (
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={busyId === post.id}
                      onClick={() => onMoveToDraft(post.id)}
                    >
                      Draft
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Delete post"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={busyId === post.id}
                    onClick={() => onDelete(post.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
