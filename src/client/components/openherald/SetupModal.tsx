import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import type { GatewayProviderStatusSummary } from "@/server/channels";
import type { NativeOAuthConfigStatus } from "@/server/providers/oauth-core";
import { ProviderBadge } from "./ProviderBadge";

const CONFIGURE_COMMAND = "everyapp configure open-herald";

export function SetupModal({
  open,
  onOpenChange,
  gatewayStatuses,
  nativeOAuthStatuses,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gatewayStatuses: GatewayProviderStatusSummary[];
  nativeOAuthStatuses: NativeOAuthConfigStatus[];
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(CONFIGURE_COMMAND);
      setCopied(true);
      toast.success("Copied command");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy command");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Set up OpenHerald</DialogTitle>
          <DialogDescription>
            Configure required AI access and optional social platform
            integrations for your workspace.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-sm">
          <section className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Run in a terminal
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
              <code className="truncate font-mono text-xs">
                {CONFIGURE_COMMAND}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Copy configure command"
                onClick={() => void handleCopy()}
              >
                {copied ? (
                  <Check className="size-3.5 text-primary" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Sets <code>OPENROUTER_API_KEY</code> on the Gateway (for AI
              caption adaptation), auto-generates{" "}
              <code>OPEN_HERALD_CREDENTIAL_KEY</code>, and walks through each
              optional platform below.
            </p>
          </section>

          <section className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Gateway OAuth / Composio (Optional)
            </p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {gatewayStatuses.map((gw) => (
                <li
                  key={gw.providerId}
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2">
                    <ProviderBadge provider={gw.socialProvider} compact />
                    <span className="text-xs font-medium">{gw.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        gw.state === "connected"
                          ? "secondary"
                          : gw.state === "needs_reconnect"
                            ? "destructive"
                            : "outline"
                      }
                      className="text-[10px]"
                    >
                      {gw.state === "connected"
                        ? "Connected"
                        : gw.state === "needs_reconnect"
                          ? "Needs Reconnect"
                          : "Off"}
                    </Badge>
                    {gw.connectUrl && gw.state !== "connected" && (
                      <Button
                        variant="outline"
                        size="xs"
                        render={<a href={gw.connectUrl} />}
                      >
                        Set up
                        <ExternalLink className="size-3" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Direct Native OAuth (Optional)
            </p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {nativeOAuthStatuses.map((item) => (
                <li
                  key={item.provider}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <ProviderBadge provider={item.provider} compact />
                    <span className="text-xs font-medium">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={item.configured ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {item.configured ? "Ready" : "Off"}
                    </Badge>
                    {item.configured ? (
                      <Button
                        variant="outline"
                        size="xs"
                        render={
                          <a href={`/api/oauth/${item.provider}/start`} />
                        }
                      >
                        Connect
                        <ExternalLink className="size-3" />
                      </Button>
                    ) : (
                      <code className="font-mono text-[10px] text-muted-foreground">
                        {item.clientIdEnv}
                      </code>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-1 rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">
              Direct Token / Webhook Channels
            </p>
            <p>
              <strong>Bluesky</strong> (app password),{" "}
              <strong>Mastodon</strong> (access token), and{" "}
              <strong>Discord</strong> (webhook URL) are connected directly in
              the Add Channel form below — no extra app secrets needed.
            </p>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
