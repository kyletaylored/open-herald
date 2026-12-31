import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { CalendarDays, List, PenSquare } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { CalendarGrid } from "@/client/components/openherald/CalendarGrid";
import { MetricsBar } from "@/client/components/openherald/MetricsBar";
import { QueueList } from "@/client/components/openherald/QueueList";
import { Button } from "@/client/components/ui/button";
import { getChannels } from "@/serverFunctions/channels";
import {
  getOverviewMetrics,
  publishPostNow,
  runDispatchNow,
} from "@/serverFunctions/dispatch";
import {
  deletePost,
  duplicatePost,
  getPosts,
  moveToDraft,
  reschedulePost,
} from "@/serverFunctions/posts";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [posts, channels, metrics] = await Promise.all([
      getPosts(),
      getChannels(),
      getOverviewMetrics(),
    ]);
    return { posts, channels, metrics };
  },
  head: () => ({ meta: [{ title: "OpenHerald" }] }),
  component: CalendarPage,
});

function CalendarPage() {
  const { posts, channels, metrics } = Route.useLoaderData();
  const router = useRouter();
  const [view, setView] = useState<"calendar" | "queue">("calendar");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);

  async function runAction(
    id: string,
    work: () => Promise<unknown>,
    successMsg: string,
  ) {
    setBusyId(id);
    try {
      await work();
      toast.success(successMsg);
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunDispatch() {
    setDispatching(true);
    try {
      const summary = await runDispatchNow();
      toast.success(
        `Dispatch complete: ${summary.published} published, ${summary.failed} failed, ${summary.skipped} skipped.`,
      );
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setDispatching(false);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="OpenHerald"
        description="Plan, compose, and schedule posts across all your social channels."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
              <Button
                variant={view === "calendar" ? "secondary" : "ghost"}
                size="xs"
                onClick={() => setView("calendar")}
              >
                <CalendarDays className="size-3.5" />
                Calendar
              </Button>
              <Button
                variant={view === "queue" ? "secondary" : "ghost"}
                size="xs"
                onClick={() => setView("queue")}
              >
                <List className="size-3.5" />
                Queue
              </Button>
            </div>
            <Button size="sm" render={<Link to="/composer" />}>
              <PenSquare className="size-3.5" />
              New Post
            </Button>
          </div>
        }
      />

      <MetricsBar
        metrics={metrics}
        dispatching={dispatching}
        onRunDispatch={() => void handleRunDispatch()}
      />

      {view === "calendar" ? (
        <CalendarGrid
          posts={posts}
          busyId={busyId}
          onReschedule={(id, scheduledAt) =>
            void runAction(
              id,
              () => reschedulePost({ data: { id, scheduledAt } }),
              "Post rescheduled",
            )
          }
          onPublishNow={(id) =>
            void runAction(
              id,
              () => publishPostNow({ data: { id, trigger: "publish_now" } }),
              "Publish attempt completed",
            )
          }
          onDuplicate={(id) =>
            void runAction(
              id,
              () => duplicatePost({ data: { id } }),
              "Post duplicated to drafts",
            )
          }
          onMoveToDraft={(id) =>
            void runAction(
              id,
              () => moveToDraft({ data: { id } }),
              "Moved to draft",
            )
          }
          onDelete={(id) =>
            void runAction(
              id,
              () => deletePost({ data: { id } }),
              "Post deleted",
            )
          }
        />
      ) : (
        <QueueList
          posts={posts}
          channels={channels}
          busyId={busyId}
          onPublishNow={(id, trigger = "publish_now") =>
            void runAction(
              id,
              () => publishPostNow({ data: { id, trigger } }),
              trigger === "retry" ? "Retry completed" : "Publish completed",
            )
          }
          onDuplicate={(id) =>
            void runAction(
              id,
              () => duplicatePost({ data: { id } }),
              "Post duplicated to drafts",
            )
          }
          onMoveToDraft={(id) =>
            void runAction(
              id,
              () => moveToDraft({ data: { id } }),
              "Moved to draft",
            )
          }
          onDelete={(id) =>
            void runAction(
              id,
              () => deletePost({ data: { id } }),
              "Post deleted",
            )
          }
        />
      )}
    </AppShell>
  );
}
