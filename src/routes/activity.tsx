import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ExternalLink, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { MetricsBar } from "@/client/components/openherald/MetricsBar";
import { ProviderBadge } from "@/client/components/openherald/ProviderBadge";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  getDispatchLogs,
  getOverviewMetrics,
  publishPostNow,
  runDispatchNow,
} from "@/serverFunctions/dispatch";

export const Route = createFileRoute("/activity")({
  loader: async () => {
    const [metrics, logs] = await Promise.all([
      getOverviewMetrics(),
      getDispatchLogs(),
    ]);
    return { metrics, logs };
  },
  head: () => ({ meta: [{ title: "Activity · OpenHerald" }] }),
  component: ActivityPage,
});

function ActivityPage() {
  const { metrics, logs } = Route.useLoaderData();
  const router = useRouter();
  const [dispatching, setDispatching] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  async function handleRunDispatch() {
    setDispatching(true);
    try {
      const summary = await runDispatchNow();
      toast.success(
        `Dispatch finished: ${summary.published} published, ${summary.failed} failed, ${summary.skipped} skipped.`,
      );
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setDispatching(false);
    }
  }

  async function handleRetry(postId: string) {
    setRetryingId(postId);
    try {
      const res = await publishPostNow({
        data: { id: postId, trigger: "retry" },
      });
      if (res.status === "published") {
        toast.success("Retry succeeded.");
      } else {
        toast.error(res.errorMessage ?? "Retry failed.");
      }
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Activity & Dispatch Log"
        description="Lightweight publish history, dispatch latencies, sanitized error messages, and manual retry triggers."
      />

      <MetricsBar
        metrics={metrics}
        dispatching={dispatching}
        onRunDispatch={() => void handleRunDispatch()}
      />

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">
          Recent Dispatches ({logs.length})
        </h2>
        {logs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No dispatch attempts recorded yet. Schedule or publish a post to see
            activity here.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time</th>
                  <th className="px-4 py-2.5 font-medium">Post</th>
                  <th className="px-4 py-2.5 font-medium">Channel</th>
                  <th className="px-4 py-2.5 font-medium">Trigger</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Latency</th>
                  <th className="px-4 py-2.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <p className="truncate font-medium">
                        {log.postTitle || "Untitled post"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {log.postSnippet}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <ProviderBadge provider={log.provider} compact />
                        <span className="text-xs">
                          {log.channelName ?? "Deleted"}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                      {log.trigger}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <Badge
                        variant={
                          log.status === "published" ? "secondary" : "destructive"
                        }
                        className="text-[11px]"
                      >
                        {log.status}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                      {log.latencyMs} ms
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {log.status === "published" && log.externalUrl ? (
                        <a
                          href={log.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          {log.externalId ?? "View"}
                          <ExternalLink className="size-3" />
                        </a>
                      ) : log.status === "failed" ? (
                        <div className="flex items-center gap-2">
                          <span className="max-w-xs truncate text-destructive">
                            {log.errorMessage ?? "Publish failed"}
                          </span>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={retryingId === log.postId}
                            onClick={() => void handleRetry(log.postId)}
                          >
                            <RotateCcw className="size-3" />
                            Retry
                          </Button>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
