import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileEdit,
  Send,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import type { PostDTO } from "@/server/posts";
import { ProviderBadge } from "./ProviderBadge";
import { StatusBadge } from "./StatusBadge";

type CalendarMode = "month" | "week";

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toLocalDatetimeInputValue(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CalendarGrid({
  posts,
  busyId,
  onReschedule,
  onPublishNow,
  onDuplicate,
  onMoveToDraft,
  onDelete,
}: {
  posts: PostDTO[];
  busyId: string | null;
  onReschedule: (postId: string, utcIso: string) => void;
  onPublishNow: (postId: string) => void;
  onDuplicate: (postId: string) => void;
  onMoveToDraft: (postId: string) => void;
  onDelete: (postId: string) => void;
}) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState<PostDTO | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState("");

  const days = useMemo(() => {
    if (mode === "week") {
      const start = startOfDay(cursor);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursor, mode]);

  const postsByDay = useMemo(() => {
    const map = new Map<string, PostDTO[]>();
    for (const post of posts) {
      const rawDate = post.scheduledAt ?? post.publishedAt ?? post.createdAt;
      const key = dateKey(new Date(rawDate));
      const list = map.get(key) ?? [];
      list.push(post);
      map.set(key, list);
    }
    return map;
  }, [posts]);

  const todayKey = dateKey(new Date());
  const headerLabel =
    mode === "month"
      ? cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : `${days[0]!.toLocaleDateString(undefined, { month: "short", day: "numeric" })} - ${days[6]!.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;

  function step(dir: -1 | 1) {
    const next = new Date(cursor);
    if (mode === "month") {
      next.setMonth(next.getMonth() + dir);
    } else {
      next.setDate(next.getDate() + dir * 7);
    }
    setCursor(next);
  }

  function openPost(post: PostDTO) {
    setSelected(post);
    setRescheduleValue(toLocalDatetimeInputValue(post.scheduledAt));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous period"
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCursor(startOfDay(new Date()))}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next period"
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
          <h2 className="ml-2 text-base font-semibold">{headerLabel}</h2>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          <Button
            variant={mode === "month" ? "secondary" : "ghost"}
            size="xs"
            onClick={() => setMode("month")}
          >
            Month
          </Button>
          <Button
            variant={mode === "week" ? "secondary" : "ghost"}
            size="xs"
            onClick={() => setMode("week")}
          >
            Week
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label) => (
            <div key={label} className="py-2">
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-border">
          {days.map((day) => {
            const key = dateKey(day);
            const dayPosts = postsByDay.get(key) ?? [];
            const inMonth =
              mode === "week" || day.getMonth() === cursor.getMonth();
            const isToday = key === todayKey;

            return (
              <div
                key={key}
                className={`min-h-24 p-1.5 ${mode === "week" ? "min-h-48" : ""} ${
                  inMonth ? "bg-card" : "bg-muted/20 text-muted-foreground"
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={
                      isToday
                        ? "inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
                        : "px-1 text-xs font-medium"
                    }
                  >
                    {day.getDate()}
                  </span>
                  {dayPosts.length > 0 && (
                    <span className="text-[10px] text-muted-foreground">
                      {dayPosts.length}
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  {dayPosts.slice(0, mode === "week" ? 12 : 3).map((post) => {
                    const timeLabel = post.scheduledAt
                      ? new Date(post.scheduledAt).toLocaleTimeString(
                          undefined,
                          { hour: "2-digit", minute: "2-digit" },
                        )
                      : "";
                    const tone =
                      post.status === "failed"
                        ? "border-destructive/40 bg-destructive/10 text-destructive"
                        : post.status === "published"
                          ? "border-border bg-secondary text-secondary-foreground"
                          : post.status === "scheduled"
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-muted text-muted-foreground";
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => openPost(post)}
                        className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[11px] transition-opacity hover:opacity-80 ${tone}`}
                      >
                        {timeLabel ? `${timeLabel} ` : ""}
                        {post.title || post.baseContent || "Untitled post"}
                      </button>
                    );
                  })}
                  {mode === "month" && dayPosts.length > 3 && (
                    <p className="px-1 text-[10px] text-muted-foreground">
                      +{dayPosts.length - 3} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <StatusBadge status={selected.status} />
                  {selected.targets.map((t) => (
                    <ProviderBadge
                      key={t.id}
                      provider={t.channel.provider}
                      compact
                    />
                  ))}
                </div>
                <DialogTitle className="pt-1">
                  {selected.title || "Untitled post"}
                </DialogTitle>
                <DialogDescription>
                  {selected.scheduledAt
                    ? `Scheduled for ${new Date(selected.scheduledAt).toLocaleString()}`
                    : selected.publishedAt
                      ? `Published ${new Date(selected.publishedAt).toLocaleString()}`
                      : "Draft post"}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <p className="whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  {selected.baseContent || "(No text content)"}
                </p>

                {selected.lastError && (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
                    {selected.lastError}
                  </p>
                )}

                {selected.status !== "published" &&
                  selected.status !== "publishing" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="calendar-reschedule">
                        Quick reschedule (local time)
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          id="calendar-reschedule"
                          type="datetime-local"
                          value={rescheduleValue}
                          onChange={(e) => setRescheduleValue(e.target.value)}
                        />
                        <Button
                          size="sm"
                          disabled={!rescheduleValue || busyId === selected.id}
                          onClick={() => {
                            const utcIso = new Date(
                              rescheduleValue,
                            ).toISOString();
                            onReschedule(selected.id, utcIso);
                            setSelected(null);
                          }}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      render={
                        <Link
                          to="/composer"
                          search={{ postId: selected.id }}
                        />
                      }
                    >
                      <FileEdit className="size-3.5" />
                      Edit
                    </Button>
                    {selected.status !== "published" &&
                      selected.status !== "publishing" && (
                        <Button
                          size="sm"
                          disabled={busyId === selected.id}
                          onClick={() => {
                            onPublishNow(selected.id);
                            setSelected(null);
                          }}
                        >
                          <Send className="size-3.5" />
                          Publish Now
                        </Button>
                      )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busyId === selected.id}
                      onClick={() => {
                        onDuplicate(selected.id);
                        setSelected(null);
                      }}
                    >
                      <Copy className="size-3.5" />
                      Duplicate
                    </Button>
                    {selected.status !== "draft" &&
                      selected.status !== "publishing" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyId === selected.id}
                          onClick={() => {
                            onMoveToDraft(selected.id);
                            setSelected(null);
                          }}
                        >
                          Move to Draft
                        </Button>
                      )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete post"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={busyId === selected.id}
                    onClick={() => {
                      onDelete(selected.id);
                      setSelected(null);
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
