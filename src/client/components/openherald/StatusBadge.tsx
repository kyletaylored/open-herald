import { Badge } from "@/client/components/ui/badge";
import type { PostStatus } from "@/server/posts";

const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  publishing: "Publishing",
  published: "Published",
  failed: "Failed",
};

const STATUS_CLASSES: Record<PostStatus, string> = {
  draft: "bg-muted text-muted-foreground border-border",
  scheduled: "bg-primary/10 text-primary border-primary/25",
  publishing: "bg-accent text-accent-foreground border-border",
  published: "bg-secondary text-secondary-foreground border-border",
  failed: "bg-destructive/10 text-destructive border-destructive/30",
};

export function StatusBadge({ status }: { status: PostStatus }) {
  return (
    <Badge
      variant="outline"
      className={`text-xs font-medium ${STATUS_CLASSES[status]}`}
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}
