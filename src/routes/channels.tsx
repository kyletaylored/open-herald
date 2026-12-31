import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { ProviderBadge } from "@/client/components/openherald/ProviderBadge";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import {
  createChannel,
  deleteChannel,
  getChannels,
  updateChannel,
} from "@/serverFunctions/channels";
import {
  PROVIDER_SPECS,
  SOCIAL_PROVIDERS,
  type SocialProviderId,
} from "@/shared/providers";

export const Route = createFileRoute("/channels")({
  loader: async () => ({ channels: await getChannels() }),
  head: () => ({ meta: [{ title: "Channels · OpenHerald" }] }),
  component: ChannelsPage,
});

function ChannelsPage() {
  const { channels } = Route.useLoaderData();
  const router = useRouter();
  const [provider, setProvider] = useState<SocialProviderId>("x");
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !handle.trim()) {
      toast.error("Name and handle are required.");
      return;
    }
    setBusy(true);
    try {
      await createChannel({
        data: {
          provider,
          name: name.trim(),
          handle: handle.trim(),
          simulateFailure,
        },
      });
      setName("");
      setHandle("");
      setSimulateFailure(false);
      toast.success("Channel connected (mock/dry-run mode)");
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add channel");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(id: string, current: "active" | "paused" | "error") {
    try {
      await updateChannel({
        data: { id, status: current === "active" ? "paused" : "active" },
      });
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function toggleFailure(id: string, current: boolean) {
    try {
      await updateChannel({
        data: { id, simulateFailure: !current },
      });
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteChannel({ data: { id } });
      toast.success("Channel removed");
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Connected Channels"
        description="Manage social accounts scoped to your organization. Channels run in Mock/Dry-Run mode until live OAuth credentials are configured."
      />

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs"
      >
        <h2 className="text-sm font-semibold">Add Channel (Mock / Dry-Run)</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="channel-provider">Platform</Label>
            <Select
              value={provider}
              onValueChange={(v) => setProvider((v as SocialProviderId) ?? "x")}
            >
              <SelectTrigger id="channel-provider" className="w-full">
                <SelectValue placeholder="Platform" />
              </SelectTrigger>
              <SelectContent>
                {SOCIAL_PROVIDERS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PROVIDER_SPECS[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-name">Display name</Label>
            <Input
              id="channel-name"
              placeholder="e.g. Company X"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-handle">Handle</Label>
            <Input
              id="channel-handle"
              placeholder="e.g. @openherald"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <Checkbox
              checked={simulateFailure}
              onCheckedChange={(checked) => setSimulateFailure(checked)}
            />
            Simulate publish failures (for testing retry flows)
          </label>
          <Button type="submit" size="sm" disabled={busy}>
            <Plus className="size-3.5" />
            Connect Channel
          </Button>
        </div>
      </form>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">
          Connected Accounts ({channels.length})
        </h2>
        {channels.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No channels connected yet. Add one above to get started.
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            {channels.map((channel) => {
              const spec = PROVIDER_SPECS[channel.provider];
              return (
                <li
                  key={channel.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ProviderBadge provider={channel.provider} />
                      <span className="font-medium">{channel.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {channel.handle}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {channel.mode}
                      </Badge>
                      <Badge
                        variant={
                          channel.status === "active" ? "secondary" : "outline"
                        }
                        className="text-[10px]"
                      >
                        {channel.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Limit: {spec.characterLimit} chars · Max{" "}
                      {spec.maxMediaPerItem} media/item · Max{" "}
                      {spec.maxThreadLength} thread items
                      {spec.requiresMedia ? " · Media required" : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox
                        checked={channel.simulateFailure}
                        onCheckedChange={() =>
                          void toggleFailure(channel.id, channel.simulateFailure)
                        }
                      />
                      Simulate fail
                    </label>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        void toggleStatus(channel.id, channel.status)
                      }
                    >
                      {channel.status === "active" ? "Pause" : "Activate"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Delete ${channel.name}`}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDelete(channel.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-5 text-sm shadow-xs">
        <h2 className="font-semibold">Live OAuth Provider Configuration</h2>
        <p className="text-muted-foreground">
          Optional social API credentials are declared under{" "}
          <code>features</code> in <code>everyapp.config.ts</code>. The app
          never exposes tokens in API responses.
        </p>
        <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
          <li>
            Local dev: copy <code>.dev.vars.example</code> to{" "}
            <code>.dev.vars</code> and fill in provider keys.
          </li>
          <li>
            After deploy: run <code>everyapp configure open-herald</code> to
            enter secrets securely at hidden prompts.
          </li>
          <li>
            Optional AI helpers should route through the EveryApp Gateway via{" "}
            <code>everyapp provider add &lt;provider&gt;</code>.
          </li>
        </ul>
      </div>
    </AppShell>
  );
}
