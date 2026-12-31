import { Play, RefreshCw } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import type { OverviewMetrics } from "@/server/dispatch";

export function MetricsBar({
  metrics,
  dispatching,
  onRunDispatch,
}: {
  metrics: OverviewMetrics;
  dispatching: boolean;
  onRunDispatch: () => void;
}) {
  const cards = [
    { label: "Total Scheduled", value: metrics.totalScheduled },
    { label: "Published This Week", value: metrics.publishedThisWeek },
    {
      label: "Failed / Attention",
      value: metrics.failedAttention,
      highlight: metrics.failedAttention > 0,
    },
    { label: "Active Channels", value: metrics.activeChannels },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-border bg-card px-4 py-3 text-card-foreground shadow-xs"
          >
            <p className="text-xs text-muted-foreground">{card.label}</p>
            <p
              className={
                card.highlight
                  ? "mt-1 text-2xl font-semibold tracking-tight text-destructive"
                  : "mt-1 text-2xl font-semibold tracking-tight"
              }
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          disabled={dispatching}
          onClick={onRunDispatch}
        >
          {dispatching ? (
            <RefreshCw className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Play className="size-3.5" aria-hidden />
          )}
          {dispatching ? "Running Dispatch..." : "Run Dispatch Now"}
        </Button>
      </div>
    </div>
  );
}
