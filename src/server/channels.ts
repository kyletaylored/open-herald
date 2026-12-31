import {
  connectUrl as buildConnectUrl,
  integrationStatus,
} from "@every-app/sdk/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { authTierValues, channels, connectionStateValues } from "@/db/schema";
import { SOCIAL_PROVIDERS, type SocialProviderId } from "@/shared/providers";
import {
  type ConnectionHealthResult,
  type ConnectionState,
  GATEWAY_OAUTH_PROVIDERS,
  type ProviderAuthTier,
  type ProviderChannelContext,
  type ProviderRuntimeContext,
  isGatewaySocialProvider,
  resolveProviderAdapter,
} from "./providers";
import { assertValidDiscordWebhookUrl } from "./providers/discord";
import {
  assertSafePublicHttpsUrl,
  decryptChannelSecret,
  encryptChannelSecret,
} from "./providers/security";

export interface ChannelSummary {
  id: string;
  provider: SocialProviderId;
  name: string;
  handle: string;
  avatarUrl: string | null;
  authTier: ProviderAuthTier;
  instanceUrl: string | null;
  gatewayProviderId: string | null;
  connectionState: ConnectionState;
  lastHealthCheckAt: string | null;
  lastHealthError: string | null;
  mode: "mock" | "live";
  status: "active" | "paused" | "error";
  simulateFailure: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayProviderStatusSummary {
  socialProvider: "x" | "slack";
  providerId: "x-oauth" | "slack";
  label: string;
  configured: boolean;
  ready: boolean;
  state: ConnectionState;
  accountLabel: string | null;
  connectUrl: string | null;
  setup: string | null;
}

// Explicit projection: credentialsEncrypted and gatewayConnectionOwnerUserId
// are NEVER returned in public API responses.
export const publicChannelColumns = {
  id: channels.id,
  provider: channels.provider,
  name: channels.name,
  handle: channels.handle,
  avatarUrl: channels.avatarUrl,
  authTier: channels.authTier,
  instanceUrl: channels.instanceUrl,
  gatewayProviderId: channels.gatewayProviderId,
  connectionState: channels.connectionState,
  lastHealthCheckAt: channels.lastHealthCheckAt,
  lastHealthError: channels.lastHealthError,
  mode: channels.mode,
  status: channels.status,
  simulateFailure: channels.simulateFailure,
  createdAt: channels.createdAt,
  updatedAt: channels.updatedAt,
};

export const createChannelInput = z
  .object({
    provider: z.enum(SOCIAL_PROVIDERS),
    name: z.string().trim().min(1, "Name is required").max(80),
    handle: z.string().trim().min(1, "Handle is required").max(80),
    authTier: z.enum(["mock", "token", "gateway_oauth"]).default("mock"),
    instanceUrl: z.string().trim().max(300).optional().or(z.literal("")),
    accessSecret: z.string().trim().max(500).optional().or(z.literal("")),
    gatewayProviderId: z
      .enum(["x-oauth", "slack"])
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .url("Avatar URL must be a valid URL")
      .refine((url) => url.startsWith("https://") || url.startsWith("http://"), {
        message: "Avatar URL must use http or https",
      })
      .optional()
      .or(z.literal("")),
    simulateFailure: z.boolean().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.authTier === "token") {
      if (
        val.provider !== "bluesky" &&
        val.provider !== "mastodon" &&
        val.provider !== "discord"
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["provider"],
          message:
            "Tier 1 token auth is currently supported for Bluesky, Mastodon, and Discord.",
        });
      }
      if (!val.accessSecret) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accessSecret"],
          message:
            val.provider === "discord"
              ? "Discord webhook URL is required for Tier 1 auth."
              : "App password or access token is required for Tier 1 auth.",
        });
      }
      if (val.provider === "mastodon" && !val.instanceUrl) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["instanceUrl"],
          message: "Instance URL is required for Mastodon.",
        });
      }
    }
    if (val.authTier === "gateway_oauth") {
      if (!isGatewaySocialProvider(val.provider)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["provider"],
          message:
            "Tier 2 Gateway OAuth is currently wired for X and Slack.",
        });
      }
    }
  });

export const updateChannelInput = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80).optional(),
    handle: z.string().trim().min(1).max(80).optional(),
    instanceUrl: z.string().trim().max(300).optional().or(z.literal("")),
    accessSecret: z.string().trim().max(500).optional().or(z.literal("")),
    status: z.enum(["active", "paused", "error"]).optional(),
    connectionState: z.enum(connectionStateValues).optional(),
    simulateFailure: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.name !== undefined ||
      v.handle !== undefined ||
      v.instanceUrl !== undefined ||
      v.accessSecret !== undefined ||
      v.status !== undefined ||
      v.connectionState !== undefined ||
      v.simulateFailure !== undefined,
    "Provide at least one field to update",
  );

export const channelIdInput = z.object({ id: z.string().uuid() }).strict();
export const deleteChannelInput = channelIdInput;

export function listChannels(orgId: string): Promise<ChannelSummary[]> {
  return db
    .select(publicChannelColumns)
    .from(channels)
    .where(eq(channels.orgId, orgId))
    .orderBy(asc(channels.createdAt), asc(channels.id));
}

export async function getChannel(
  orgId: string,
  channelId: string,
): Promise<ChannelSummary | null> {
  const [row] = await db
    .select(publicChannelColumns)
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.id, channelId)));
  return row ?? null;
}

async function getChannelWithCredentials(
  orgId: string,
  channelId: string,
  env?: Record<string, unknown>,
): Promise<ProviderChannelContext | null> {
  const [row] = await db
    .select()
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.id, channelId)));
  if (!row) return null;

  let decryptedSecret: string | undefined;
  if (
    (row.authTier === "token" || row.authTier === "native_oauth") &&
    row.credentialsEncrypted
  ) {
    decryptedSecret = await decryptChannelSecret(row.credentialsEncrypted, env);
  }

  return {
    id: row.id,
    orgId: row.orgId,
    provider: row.provider,
    name: row.name,
    handle: row.handle,
    authTier: row.authTier,
    mode: row.mode,
    status: row.status,
    simulateFailure: row.simulateFailure,
    instanceUrl: row.instanceUrl,
    gatewayProviderId: row.gatewayProviderId,
    gatewayConnectionOwnerUserId: row.gatewayConnectionOwnerUserId,
    decryptedSecret,
  };
}

export async function createChannel(
  orgId: string,
  userId: string,
  input: z.infer<typeof createChannelInput>,
  env?: Record<string, unknown>,
): Promise<ChannelSummary> {
  const now = new Date().toISOString();
  const authTier = input.authTier;

  let instanceUrl: string | null = null;
  if (input.instanceUrl) {
    instanceUrl = assertSafePublicHttpsUrl(input.instanceUrl);
  } else if (authTier === "token" && input.provider === "bluesky") {
    const defaultPds =
      typeof env?.BLUESKY_SERVICE_URL === "string" && env.BLUESKY_SERVICE_URL
        ? env.BLUESKY_SERVICE_URL
        : "https://bsky.social";
    instanceUrl = assertSafePublicHttpsUrl(defaultPds);
  }

  let credentialsEncrypted: string | null = null;
  if (authTier === "token" && input.accessSecret) {
    const secretToEncrypt =
      input.provider === "discord"
        ? assertValidDiscordWebhookUrl(input.accessSecret)
        : input.accessSecret;
    credentialsEncrypted = await encryptChannelSecret(secretToEncrypt, env);
  }

  const gatewayProviderId =
    authTier === "gateway_oauth" && isGatewaySocialProvider(input.provider)
      ? (input.gatewayProviderId ?? GATEWAY_OAUTH_PROVIDERS[input.provider])
      : null;

  const gatewayConnectionOwnerUserId =
    authTier === "gateway_oauth" ? userId : null;

  const mode = authTier === "mock" ? "mock" : "live";
  const connectionState: ConnectionState =
    authTier === "gateway_oauth" ? "disconnected" : "connected";

  const [row] = await db
    .insert(channels)
    .values({
      id: crypto.randomUUID(),
      orgId,
      createdByUserId: userId,
      provider: input.provider,
      name: input.name,
      handle:
        input.handle.startsWith("@") || input.provider === "slack"
          ? input.handle
          : `@${input.handle}`,
      avatarUrl: input.avatarUrl ? input.avatarUrl : null,
      authTier: authTier as (typeof authTierValues)[number],
      instanceUrl,
      gatewayProviderId,
      gatewayConnectionOwnerUserId,
      connectionState,
      credentialsEncrypted,
      mode,
      status: "active",
      simulateFailure: input.simulateFailure ?? false,
      createdAt: now,
      updatedAt: now,
    })
    .returning(publicChannelColumns);
  return row!;
}

export async function updateChannel(
  orgId: string,
  { id, ...patch }: z.infer<typeof updateChannelInput>,
  env?: Record<string, unknown>,
): Promise<ChannelSummary | null> {
  const next: Partial<typeof channels.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.handle !== undefined) {
    next.handle = patch.handle.trim();
  }
  if (patch.instanceUrl !== undefined) {
    next.instanceUrl = patch.instanceUrl
      ? assertSafePublicHttpsUrl(patch.instanceUrl)
      : null;
  }
  if (patch.accessSecret) {
    next.credentialsEncrypted = await encryptChannelSecret(
      patch.accessSecret,
      env,
    );
  }
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.connectionState !== undefined) {
    next.connectionState = patch.connectionState;
  }
  if (patch.simulateFailure !== undefined) {
    next.simulateFailure = patch.simulateFailure;
  }

  const [row] = await db
    .update(channels)
    .set(next)
    .where(and(eq(channels.orgId, orgId), eq(channels.id, id)))
    .returning(publicChannelColumns);
  return row ?? null;
}

export async function deleteChannel(
  orgId: string,
  { id }: z.infer<typeof deleteChannelInput>,
): Promise<ChannelSummary | null> {
  const [row] = await db
    .delete(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.id, id)))
    .returning(publicChannelColumns);
  return row ?? null;
}

export async function checkChannelHealth(
  orgId: string,
  channelId: string,
  runtime?: ProviderRuntimeContext,
): Promise<ConnectionHealthResult> {
  const context = await getChannelWithCredentials(
    orgId,
    channelId,
    runtime?.env,
  );
  if (!context) {
    throw new Error("Channel not found.");
  }

  const adapter = resolveProviderAdapter(context.provider, context.authTier);
  const result = await adapter.checkConnectionHealth(context, {
    ...runtime,
    onTokenRefreshed: async (serializedBundle: string) => {
      const reEncrypted = await encryptChannelSecret(
        serializedBundle,
        runtime?.env,
      );
      await db
        .update(channels)
        .set({
          credentialsEncrypted: reEncrypted,
          updatedAt: new Date().toISOString(),
        })
        .where(and(eq(channels.orgId, orgId), eq(channels.id, channelId)));
    },
  });
  const now = new Date().toISOString();
  const persistedState: ConnectionState =
    result.state === "mock" ? "connected" : result.state;

  await db
    .update(channels)
    .set({
      connectionState: persistedState,
      lastHealthCheckAt: now,
      lastHealthError: result.ok
        ? null
        : result.error
          ? result.error.slice(0, 400)
          : null,
      updatedAt: now,
    })
    .where(and(eq(channels.orgId, orgId), eq(channels.id, channelId)));

  return result;
}

export async function getGatewayProviderStatuses(
  env: Record<string, unknown>,
  returnTo?: string,
): Promise<GatewayProviderStatusSummary[]> {
  const entries: Array<{
    socialProvider: "x" | "slack";
    providerId: "x-oauth" | "slack";
    label: string;
  }> = [
    { socialProvider: "x", providerId: "x-oauth", label: "X (x-oauth)" },
    { socialProvider: "slack", providerId: "slack", label: "Slack (slack)" },
  ];

  const results: GatewayProviderStatusSummary[] = [];
  for (const entry of entries) {
    try {
      const status = await integrationStatus({
        env,
        provider: entry.providerId,
      });
      const oauth = status as {
        configured: boolean;
        ready: boolean;
        setup?: string | null;
        connection?: {
          label: string | null;
          ready: boolean;
          reconnect?: true;
        } | null;
      };
      const state: ConnectionState =
        oauth.ready && oauth.connection?.ready
          ? "connected"
          : oauth.connection?.reconnect
            ? "needs_reconnect"
            : "disconnected";
      const link = oauth.configured
        ? buildConnectUrl({
            env,
            provider: entry.providerId,
            returnTo,
          })
        : null;
      results.push({
        socialProvider: entry.socialProvider,
        providerId: entry.providerId,
        label: entry.label,
        configured: oauth.configured,
        ready: oauth.ready,
        state,
        accountLabel: oauth.connection?.label ?? null,
        connectUrl: link,
        setup: oauth.setup ?? null,
      });
    } catch (err) {
      results.push({
        socialProvider: entry.socialProvider,
        providerId: entry.providerId,
        label: entry.label,
        configured: false,
        ready: false,
        state: "disconnected",
        accountLabel: null,
        connectUrl: null,
        setup:
          err instanceof Error
            ? err.message
            : `Gateway status unavailable for ${entry.providerId}.`,
      });
    }
  }
  return results;
}
