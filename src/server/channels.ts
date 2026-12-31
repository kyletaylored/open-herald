import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { channels } from "@/db/schema";
import { SOCIAL_PROVIDERS, type SocialProviderId } from "@/shared/providers";

export interface ChannelSummary {
  id: string;
  provider: SocialProviderId;
  name: string;
  handle: string;
  avatarUrl: string | null;
  mode: "mock" | "live";
  status: "active" | "paused" | "error";
  simulateFailure: boolean;
  createdAt: string;
  updatedAt: string;
}

// Explicit projection: credentialsEncrypted is NEVER returned in API responses.
export const publicChannelColumns = {
  id: channels.id,
  provider: channels.provider,
  name: channels.name,
  handle: channels.handle,
  avatarUrl: channels.avatarUrl,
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
  .strict();

export const updateChannelInput = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80).optional(),
    handle: z.string().trim().min(1).max(80).optional(),
    status: z.enum(["active", "paused", "error"]).optional(),
    simulateFailure: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.name !== undefined ||
      v.handle !== undefined ||
      v.status !== undefined ||
      v.simulateFailure !== undefined,
    "Provide at least one field to update",
  );

export const deleteChannelInput = z.object({ id: z.string().uuid() }).strict();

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

export async function createChannel(
  orgId: string,
  userId: string,
  input: z.infer<typeof createChannelInput>,
): Promise<ChannelSummary> {
  const now = new Date().toISOString();
  const [row] = await db
    .insert(channels)
    .values({
      id: crypto.randomUUID(),
      orgId,
      createdByUserId: userId,
      provider: input.provider,
      name: input.name,
      handle: input.handle.startsWith("@") ? input.handle : `@${input.handle}`,
      avatarUrl: input.avatarUrl ? input.avatarUrl : null,
      mode: "mock",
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
): Promise<ChannelSummary | null> {
  const next: Partial<typeof channels.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.handle !== undefined) {
    next.handle = patch.handle.startsWith("@")
      ? patch.handle
      : `@${patch.handle}`;
  }
  if (patch.status !== undefined) next.status = patch.status;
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
