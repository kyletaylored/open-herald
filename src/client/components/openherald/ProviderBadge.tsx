import { Badge } from "@/client/components/ui/badge";
import { PROVIDER_SPECS, type SocialProviderId } from "@/shared/providers";

export function ProviderBadge({
  provider,
  compact = false,
}: {
  provider: SocialProviderId;
  compact?: boolean;
}) {
  const spec = PROVIDER_SPECS[provider];
  return (
    <Badge variant="outline" className="gap-1 font-mono text-[11px]">
      <span>{compact ? spec.shortLabel : spec.label}</span>
    </Badge>
  );
}
