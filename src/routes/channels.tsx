import { createFileRoute, useRouter } from "@tanstack/react-router";
import {
  Activity,
  Clock,
  ExternalLink,
  KeyRound,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/client/components/AppShell";
import { PageHeader } from "@/client/components/PageHeader";
import { ProviderBadge } from "@/client/components/openherald/ProviderBadge";
import { SetupModal } from "@/client/components/openherald/SetupModal";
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
import type { ConnectionState } from "@/server/providers/types";
import {
  checkChannelHealth,
  createChannel,
  deleteChannel,
  getChannels,
  getGatewayStatuses,
  getNativeOAuthStatuses,
  updateChannel,
} from "@/serverFunctions/channels";
import {
  createScheduleSlot,
  deleteScheduleSlot,
  getScheduleSlots,
  toggleScheduleSlot,
} from "@/serverFunctions/scheduleSlots";
import {
  PROVIDER_SPECS,
  SOCIAL_PROVIDERS,
  type SocialProviderId,
} from "@/shared/providers";

export const Route = createFileRoute("/channels")({
  loader: async () => {
    const [channels, gatewayStatuses, nativeOAuthStatuses, scheduleSlots] =
      await Promise.all([
        getChannels(),
        getGatewayStatuses(),
        getNativeOAuthStatuses(),
        getScheduleSlots(),
      ]);
    return { channels, gatewayStatuses, nativeOAuthStatuses, scheduleSlots };
  },
  head: () => ({ meta: [{ title: "Channels · OpenHerald" }] }),
  component: ChannelsPage,
});

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

type FormAuthTier = "mock" | "token" | "gateway_oauth";

const TIER_LABELS: Record<string, string> = {
  mock: "Tier 0 · Mock",
  token: "Tier 1 · Token",
  gateway_oauth: "Tier 2 · Gateway OAuth",
  native_oauth: "Tier 3 · Direct OAuth",
};

function connectionStateBadge(state: ConnectionState, authTier?: string) {
  if (authTier === "mock") {
    return (
      <Badge variant="outline" className="text-[10px]">
        Mock / Dry-Run
      </Badge>
    );
  }
  if (state === "connected") {
    return (
      <Badge variant="secondary" className="text-[10px]">
        {authTier === "gateway_oauth" ? "Connected via Gateway" : "Connected"}
      </Badge>
    );
  }
  if (state === "needs_reconnect") {
    return (
      <Badge variant="destructive" className="text-[10px]">
        Needs Reconnect
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-[10px]">
      Disconnected
    </Badge>
  );
}

function ChannelsPage() {
  const { channels, gatewayStatuses, nativeOAuthStatuses, scheduleSlots } =
    Route.useLoaderData();
  const router = useRouter();
  const [authTier, setAuthTier] = useState<FormAuthTier>("mock");
  const [provider, setProvider] = useState<SocialProviderId>("x");
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [instanceUrl, setInstanceUrl] = useState("");
  const [accessSecret, setAccessSecret] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [slotDay, setSlotDay] = useState("1");
  const [slotTime, setSlotTime] = useState("09:00");
  const [slotChannelId, setSlotChannelId] = useState("org");
  const [slotTz, setSlotTz] = useState(
    () =>
      (typeof Intl !== "undefined" &&
        Intl.DateTimeFormat().resolvedOptions().timeZone) ||
      "UTC",
  );

  const availableProviders: SocialProviderId[] =
    authTier === "token"
      ? ["bluesky", "mastodon", "discord"]
      : authTier === "gateway_oauth"
        ? ["x", "slack"]
        : [...SOCIAL_PROVIDERS];

  function handleTierChange(nextTier: FormAuthTier) {
    setAuthTier(nextTier);
    setAccessSecret("");
    if (nextTier === "token") {
      setProvider("bluesky");
      setInstanceUrl("https://bsky.social");
    } else if (nextTier === "gateway_oauth") {
      setProvider("x");
      setInstanceUrl("");
    } else {
      setInstanceUrl("");
    }
  }

  function handleProviderChange(nextProvider: SocialProviderId) {
    setProvider(nextProvider);
    if (authTier === "token") {
      setInstanceUrl(
        nextProvider === "bluesky"
          ? "https://bsky.social"
          : nextProvider === "mastodon"
            ? "https://mastodon.social"
            : "",
      );
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !handle.trim()) {
      toast.error("Name and handle are required.");
      return;
    }
    if (authTier === "token" && !accessSecret.trim()) {
      toast.error("App password or access token is required for Tier 1 auth.");
      return;
    }
    setBusy(true);
    try {
      await createChannel({
        data: {
          provider,
          authTier,
          name: name.trim(),
          handle: handle.trim(),
          instanceUrl: authTier === "token" ? instanceUrl.trim() : "",
          accessSecret: authTier === "token" ? accessSecret.trim() : "",
          gatewayProviderId:
            authTier === "gateway_oauth"
              ? provider === "slack"
                ? "slack"
                : "x-oauth"
              : undefined,
          simulateFailure: authTier === "mock" ? simulateFailure : false,
        },
      });
      setName("");
      setHandle("");
      setAccessSecret("");
      setSimulateFailure(false);
      toast.success(`Channel connected (${TIER_LABELS[authTier]})`);
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add channel");
    } finally {
      setBusy(false);
    }
  }

  async function handleHealthCheck(id: string) {
    setCheckingId(id);
    try {
      const result = await checkChannelHealth({ data: { id } });
      if (result.ok) {
        toast.success(
          `Healthy${result.accountLabel ? ` (${result.accountLabel})` : ""}`,
        );
      } else {
        toast.error(result.error ?? "Channel health check failed");
      }
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Health check failed");
    } finally {
      setCheckingId(null);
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

  async function handleAddSlot(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createScheduleSlot({
        data: {
          channelId: slotChannelId === "org" ? null : slotChannelId,
          dayOfWeek: Number(slotDay),
          timeOfDay: slotTime,
          timezone: slotTz.trim() || "UTC",
        },
      });
      toast.success("Posting time slot added");
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add slot");
    }
  }

  async function handleToggleSlot(id: string, enabled: boolean) {
    try {
      await toggleScheduleSlot({ data: { id, enabled: !enabled } });
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update slot");
    }
  }

  async function handleDeleteSlot(id: string) {
    try {
      await deleteScheduleSlot({ data: { id } });
      toast.success("Time slot removed");
      await router.invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete slot");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Connected Channels"
        description="3-tier provider architecture: Tier 0 Mock/Dry-Run, Tier 1 Encrypted Token/App Password, and Tier 2 EveryApp Gateway / Composio OAuth."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSetupOpen(true)}
          >
            <Settings2 className="size-3.5" />
            Setup Guide
          </Button>
        }
      />

      <SetupModal
        open={setupOpen}
        onOpenChange={setSetupOpen}
        gatewayStatuses={gatewayStatuses}
        nativeOAuthStatuses={nativeOAuthStatuses}
      />

      <div className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">
            Tier 2 · Gateway OAuth / Composio Brokers
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          OAuth client secrets and refresh tokens stay on your EveryApp Gateway
          (or Composio) — never inside OpenHerald&apos;s database.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {gatewayStatuses.map((gw) => (
            <div
              key={gw.providerId}
              className="flex flex-col justify-between gap-2 rounded-lg border border-border p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ProviderBadge provider={gw.socialProvider} compact />
                  <span className="text-sm font-medium">{gw.label}</span>
                </div>
                {connectionStateBadge(gw.state, "gateway_oauth")}
              </div>
              {gw.accountLabel && (
                <p className="text-xs text-muted-foreground">
                  Account: {gw.accountLabel}
                </p>
              )}
              {gw.setup && !gw.ready && (
                <p className="text-xs text-muted-foreground">{gw.setup}</p>
              )}
              {gw.connectUrl && gw.state !== "connected" && (
                <div>
                  <Button
                    variant="outline"
                    size="xs"
                    render={<a href={gw.connectUrl} />}
                  >
                    {gw.state === "needs_reconnect"
                      ? "Reconnect via Gateway"
                      : "Connect via Gateway"}
                    <ExternalLink className="size-3" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs"
      >
        <h2 className="text-sm font-semibold">Add Channel</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="channel-tier">Auth Tier</Label>
            <Select
              value={authTier}
              onValueChange={(v) =>
                handleTierChange((v as FormAuthTier) ?? "mock")
              }
            >
              <SelectTrigger id="channel-tier" className="w-full">
                <SelectValue placeholder="Auth Tier" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mock">Tier 0 · Mock / Dry-Run</SelectItem>
                <SelectItem value="token">
                  Tier 1 · Token / App Password
                </SelectItem>
                <SelectItem value="gateway_oauth">
                  Tier 2 · Gateway OAuth
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-provider">Platform</Label>
            <Select
              value={provider}
              onValueChange={(v) =>
                handleProviderChange((v as SocialProviderId) ?? "x")
              }
            >
              <SelectTrigger id="channel-provider" className="w-full">
                <SelectValue placeholder="Platform" />
              </SelectTrigger>
              <SelectContent>
                {availableProviders.map((p) => (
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
              placeholder="e.g. Company Bluesky"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="channel-handle">
              {provider === "slack" ? "Slack channel ID / name" : "Handle"}
            </Label>
            <Input
              id="channel-handle"
              placeholder={
                provider === "slack" ? "C0123456789" : "@openherald"
              }
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
          </div>
        </div>

        {authTier === "token" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {provider !== "discord" && (
              <div className="space-y-1.5">
                <Label htmlFor="channel-instance">
                  {provider === "bluesky"
                    ? "PDS URL (HTTPS)"
                    : "Mastodon Instance URL (HTTPS)"}
                </Label>
                <Input
                  id="channel-instance"
                  type="url"
                  placeholder={
                    provider === "bluesky"
                      ? "https://bsky.social"
                      : "https://mastodon.social"
                  }
                  value={instanceUrl}
                  onChange={(e) => setInstanceUrl(e.target.value)}
                />
              </div>
            )}
            <div
              className={
                provider === "discord"
                  ? "space-y-1.5 sm:col-span-2"
                  : "space-y-1.5"
              }
            >
              <Label htmlFor="channel-secret">
                {provider === "bluesky"
                  ? "App Password"
                  : provider === "discord"
                    ? "Discord Webhook URL"
                    : "Access Token"}
              </Label>
              <Input
                id="channel-secret"
                type="password"
                autoComplete="new-password"
                placeholder={
                  provider === "discord"
                    ? "https://discord.com/api/webhooks/..."
                    : "Encrypted at rest with AES-256-GCM"
                }
                value={accessSecret}
                onChange={(e) => setAccessSecret(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {authTier === "mock" ? (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Checkbox
                checked={simulateFailure}
                onCheckedChange={(checked) => setSimulateFailure(checked)}
              />
              Simulate publish failures (for testing retry flows)
            </label>
          ) : authTier === "token" ? (
            <p className="text-xs text-muted-foreground">
              Credentials are validated against SSRF rules and encrypted with
              AES-256-GCM before storage. They are never returned to the browser.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Uses your EveryApp Gateway connection ID (no raw OAuth tokens in
              OpenHerald).
            </p>
          )}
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
                        {TIER_LABELS[channel.authTier] ?? channel.authTier}
                      </Badge>
                      {connectionStateBadge(
                        channel.connectionState,
                        channel.authTier,
                      )}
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
                      {channel.instanceUrl ? ` · ${channel.instanceUrl}` : ""}
                    </p>
                    {channel.lastHealthError && (
                      <p className="text-xs text-destructive">
                        {channel.lastHealthError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={checkingId === channel.id}
                      onClick={() => void handleHealthCheck(channel.id)}
                    >
                      <Activity className="size-3" />
                      {checkingId === channel.id
                        ? "Checking..."
                        : "Check Health"}
                    </Button>
                    {channel.authTier === "mock" && (
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                        <Checkbox
                          checked={channel.simulateFailure}
                          onCheckedChange={() =>
                            void toggleFailure(
                              channel.id,
                              channel.simulateFailure,
                            )
                          }
                        />
                        Simulate fail
                      </label>
                    )}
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

      <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Clock className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">
            Recurring Posting Time Slots
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Define weekly time slots so authors can queue posts with one click
          using &ldquo;Add to Next Slot&rdquo; in the Composer.
        </p>

        <form
          onSubmit={(e) => void handleAddSlot(e)}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="space-y-1.5">
            <Label htmlFor="slot-day">Day</Label>
            <Select
              value={slotDay}
              onValueChange={(v) => setSlotDay(v ?? "1")}
            >
              <SelectTrigger id="slot-day" className="w-full">
                <SelectValue placeholder="Day" />
              </SelectTrigger>
              <SelectContent>
                {DAY_NAMES.map((day, idx) => (
                  <SelectItem key={day} value={String(idx)}>
                    {day}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="slot-time">Time (24h)</Label>
            <Input
              id="slot-time"
              type="time"
              value={slotTime}
              onChange={(e) => setSlotTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="slot-tz">Timezone (IANA)</Label>
            <Input
              id="slot-tz"
              value={slotTz}
              onChange={(e) => setSlotTz(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="slot-channel">Scope</Label>
            <Select
              value={slotChannelId}
              onValueChange={(v) => setSlotChannelId(v ?? "org")}
            >
              <SelectTrigger id="slot-channel" className="w-full">
                <SelectValue placeholder="Scope" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="org">Org-wide default</SelectItem>
                {channels.map((ch) => (
                  <SelectItem key={ch.id} value={ch.id}>
                    {ch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" className="w-full">
              <Plus className="size-3.5" />
              Add Slot
            </Button>
          </div>
        </form>

        {scheduleSlots.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {scheduleSlots.map((slot) => (
              <li
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {DAY_NAMES[slot.dayOfWeek]} · {slot.timeOfDay}
                  </span>
                  <span className="text-muted-foreground">{slot.timezone}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {slot.channelName ?? "Org-wide"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void handleToggleSlot(slot.id, slot.enabled)}
                  >
                    {slot.enabled ? "Enabled" : "Paused"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Delete slot"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => void handleDeleteSlot(slot.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">
            Tier 3 · Direct Native OAuth Providers
          </h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Configure app credentials with{" "}
          <code>everyapp configure open-herald</code> (or <code>.dev.vars</code>
          ) to connect these platforms via OAuth 2.0 + automatic token refresh.
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {nativeOAuthStatuses.map((item) => (
            <div
              key={item.provider}
              className="flex flex-col justify-between gap-2 rounded-lg border border-border p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <ProviderBadge provider={item.provider} compact />
                <Badge
                  variant={item.configured ? "secondary" : "outline"}
                  className="text-[10px]"
                >
                  {item.configured ? "Configured" : "Not configured"}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">{item.label}</p>
              {item.configured ? (
                <Button
                  variant="outline"
                  size="xs"
                  render={<a href={`/api/oauth/${item.provider}/start`} />}
                >
                  Connect via OAuth
                  <ExternalLink className="size-3" />
                </Button>
              ) : (
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  {item.clientIdEnv}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-5 text-sm shadow-xs">
        <h2 className="font-semibold">Provider Setup Reference</h2>
        <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
          <li>
            <strong>Tier 0 (Mock / Dry-Run):</strong> Works immediately with no
            keys. Use <code>[FAIL_MOCK]</code> or the Simulate fail toggle to
            test error recovery.
          </li>
          <li>
            <strong>Tier 1 (Bluesky / Mastodon / Discord):</strong> Encrypted at
            rest with <code>OPEN_HERALD_CREDENTIAL_KEY</code> (auto-generated on
            deploy).
          </li>
          <li>
            <strong>Tier 2 (Gateway OAuth / Composio):</strong> Run{" "}
            <code>everyapp provider add x-oauth</code>,{" "}
            <code>everyapp provider add slack</code>, or{" "}
            <code>everyapp workspace composio on</code>.
          </li>
          <li>
            <strong>Tier 3 (Direct Native OAuth):</strong> Uses{" "}
            <code>/api/oauth/:provider/start</code> and{" "}
            <code>/api/oauth/:provider/callback</code> with PKCE and encrypted
            token refresh.
          </li>
        </ul>
      </div>
    </AppShell>
  );
}
