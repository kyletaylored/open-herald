import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  channels,
  mediaAssets,
  postItems,
  postStatusValues,
  postTargets,
  posts,
} from "@/db/schema";
import type { SocialProviderId } from "@/shared/providers";
import { publicChannelColumns } from "./channels";

export type PostStatus = (typeof postStatusValues)[number];

export interface PostItemDTO {
  id: string;
  position: number;
  content: string;
  mediaIds: string[];
}

export interface PostTargetDTO {
  id: string;
  channelId: string;
  overrideContent: string | null;
  status: PostStatus;
  externalId: string | null;
  externalUrl: string | null;
  errorMessage: string | null;
  retryCount: number;
  publishedAt: string | null;
  channel: {
    id: string;
    provider: SocialProviderId;
    name: string;
    handle: string;
    mode: "mock" | "live";
    status: "active" | "paused" | "error";
    simulateFailure: boolean;
  };
}

export interface PostDTO {
  id: string;
  title: string | null;
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  baseContent: string;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  items: PostItemDTO[];
  targets: PostTargetDTO[];
}

const isoUtcString = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString());

export const listPostsInput = z
  .object({
    status: z.enum(postStatusValues).optional(),
    channelId: z.string().uuid().optional(),
    search: z.string().trim().max(200).optional(),
    from: isoUtcString.optional(),
    to: isoUtcString.optional(),
  })
  .strict()
  .optional();

export const savePostItemInput = z
  .object({
    content: z.string().max(10000),
    mediaIds: z.array(z.string().uuid()).max(20).default([]),
  })
  .strict();

export const savePostTargetInput = z
  .object({
    channelId: z.string().uuid(),
    overrideContent: z.string().max(10000).nullable().optional(),
  })
  .strict();

export const savePostInput = z
  .object({
    id: z.string().uuid().optional(),
    title: z.string().trim().max(140).nullable().optional(),
    status: z.enum(["draft", "scheduled"]).default("draft"),
    scheduledAt: isoUtcString.nullable().optional(),
    items: z
      .array(savePostItemInput)
      .min(1, "Add at least one post item")
      .max(25),
    targets: z.array(savePostTargetInput).max(25).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "scheduled" && !data.scheduledAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scheduledAt"],
        message: "A scheduled date/time is required when scheduling a post.",
      });
    }
    if (data.status === "scheduled" && data.targets.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targets"],
        message: "Select at least one target channel before scheduling.",
      });
    }
  });

export const postIdInput = z.object({ id: z.string().uuid() }).strict();

export const reschedulePostInput = z
  .object({
    id: z.string().uuid(),
    scheduledAt: isoUtcString,
  })
  .strict();

function parseMediaIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

async function hydratePosts(
  orgId: string,
  postRows: Array<typeof posts.$inferSelect>,
): Promise<PostDTO[]> {
  if (postRows.length === 0) return [];
  const postIds = postRows.map((p) => p.id);

  const [itemRows, targetRows, channelRows] = await Promise.all([
    db
      .select()
      .from(postItems)
      .where(and(eq(postItems.orgId, orgId), inArray(postItems.postId, postIds)))
      .orderBy(asc(postItems.position), asc(postItems.id)),
    db
      .select()
      .from(postTargets)
      .where(
        and(eq(postTargets.orgId, orgId), inArray(postTargets.postId, postIds)),
      )
      .orderBy(asc(postTargets.createdAt), asc(postTargets.id)),
    db
      .select(publicChannelColumns)
      .from(channels)
      .where(eq(channels.orgId, orgId)),
  ]);

  const channelMap = new Map(channelRows.map((c) => [c.id, c]));
  const itemsByPost = new Map<string, PostItemDTO[]>();
  for (const item of itemRows) {
    const list = itemsByPost.get(item.postId) ?? [];
    list.push({
      id: item.id,
      position: item.position,
      content: item.content,
      mediaIds: parseMediaIds(item.mediaIdsJson),
    });
    itemsByPost.set(item.postId, list);
  }

  const targetsByPost = new Map<string, PostTargetDTO[]>();
  for (const target of targetRows) {
    const channel = channelMap.get(target.channelId);
    if (!channel) continue;
    const list = targetsByPost.get(target.postId) ?? [];
    list.push({
      id: target.id,
      channelId: target.channelId,
      overrideContent: target.overrideContent,
      status: target.status,
      externalId: target.externalId,
      externalUrl: target.externalUrl,
      errorMessage: target.errorMessage,
      retryCount: target.retryCount,
      publishedAt: target.publishedAt,
      channel: {
        id: channel.id,
        provider: channel.provider,
        name: channel.name,
        handle: channel.handle,
        mode: channel.mode,
        status: channel.status,
        simulateFailure: channel.simulateFailure,
      },
    });
    targetsByPost.set(target.postId, list);
  }

  return postRows.map((post) => ({
    id: post.id,
    title: post.title,
    status: post.status,
    scheduledAt: post.scheduledAt,
    publishedAt: post.publishedAt,
    baseContent: post.baseContent,
    retryCount: post.retryCount,
    lastError: post.lastError,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    items: itemsByPost.get(post.id) ?? [],
    targets: targetsByPost.get(post.id) ?? [],
  }));
}

export async function listPosts(
  orgId: string,
  filters?: z.infer<typeof listPostsInput>,
): Promise<PostDTO[]> {
  const conditions = [eq(posts.orgId, orgId)];
  if (filters?.status) {
    conditions.push(eq(posts.status, filters.status));
  }
  if (filters?.from) {
    conditions.push(gte(posts.scheduledAt, filters.from));
  }
  if (filters?.to) {
    conditions.push(lte(posts.scheduledAt, filters.to));
  }

  const rows = await db
    .select()
    .from(posts)
    .where(and(...conditions))
    .orderBy(desc(posts.scheduledAt), desc(posts.updatedAt));

  let hydrated = await hydratePosts(orgId, rows);

  if (filters?.channelId) {
    hydrated = hydrated.filter((post) =>
      post.targets.some((t) => t.channelId === filters.channelId),
    );
  }

  if (filters?.search) {
    const q = filters.search.toLowerCase();
    hydrated = hydrated.filter(
      (post) =>
        (post.title?.toLowerCase().includes(q) ?? false) ||
        post.baseContent.toLowerCase().includes(q) ||
        post.items.some((item) => item.content.toLowerCase().includes(q)) ||
        post.targets.some(
          (t) =>
            (t.overrideContent?.toLowerCase().includes(q) ?? false) ||
            t.channel.name.toLowerCase().includes(q),
        ),
    );
  }

  return hydrated;
}

export async function getPost(
  orgId: string,
  postId: string,
): Promise<PostDTO | null> {
  const [row] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.orgId, orgId), eq(posts.id, postId)));
  if (!row) return null;
  const [hydrated] = await hydratePosts(orgId, [row]);
  return hydrated ?? null;
}

async function assertOrgOwnsChannels(
  orgId: string,
  channelIds: string[],
): Promise<void> {
  const unique = Array.from(new Set(channelIds));
  if (unique.length === 0) return;
  const found = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), inArray(channels.id, unique)));
  if (found.length !== unique.length) {
    throw new Error("One or more selected channels were not found.");
  }
}

async function assertOrgOwnsMedia(
  orgId: string,
  mediaIds: string[],
): Promise<void> {
  const unique = Array.from(new Set(mediaIds));
  if (unique.length === 0) return;
  const found = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.orgId, orgId), inArray(mediaAssets.id, unique)));
  if (found.length !== unique.length) {
    throw new Error("One or more attached media assets were not found.");
  }
}

export async function savePost(
  orgId: string,
  userId: string,
  input: z.infer<typeof savePostInput>,
): Promise<PostDTO> {
  await assertOrgOwnsChannels(
    orgId,
    input.targets.map((t) => t.channelId),
  );
  await assertOrgOwnsMedia(
    orgId,
    input.items.flatMap((item) => item.mediaIds),
  );

  const now = new Date().toISOString();
  const baseContent = input.items[0]?.content ?? "";
  const postId = input.id ?? crypto.randomUUID();

  if (input.id) {
    const [updated] = await db
      .update(posts)
      .set({
        title: input.title ?? null,
        status: input.status,
        scheduledAt: input.scheduledAt ?? null,
        baseContent,
        lastError: input.status === "draft" ? null : undefined,
        updatedAt: now,
      })
      .where(and(eq(posts.orgId, orgId), eq(posts.id, input.id)))
      .returning({ id: posts.id });

    if (!updated) {
      throw new Error("Post not found.");
    }

    await db
      .delete(postItems)
      .where(and(eq(postItems.orgId, orgId), eq(postItems.postId, postId)));
    await db
      .delete(postTargets)
      .where(
        and(eq(postTargets.orgId, orgId), eq(postTargets.postId, postId)),
      );
  } else {
    await db.insert(posts).values({
      id: postId,
      orgId,
      createdByUserId: userId,
      title: input.title ?? null,
      status: input.status,
      scheduledAt: input.scheduledAt ?? null,
      baseContent,
      retryCount: 0,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i]!;
    await db.insert(postItems).values({
      id: crypto.randomUUID(),
      orgId,
      postId,
      position: i,
      content: item.content,
      mediaIdsJson: JSON.stringify(item.mediaIds),
      createdAt: now,
    });
  }

  const seenChannels = new Set<string>();
  for (const target of input.targets) {
    if (seenChannels.has(target.channelId)) continue;
    seenChannels.add(target.channelId);
    await db.insert(postTargets).values({
      id: crypto.randomUUID(),
      orgId,
      postId,
      channelId: target.channelId,
      overrideContent: target.overrideContent?.trim()
        ? target.overrideContent
        : null,
      status: input.status,
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  const result = await getPost(orgId, postId);
  if (!result) {
    throw new Error("Failed to load saved post.");
  }
  return result;
}

export async function reschedulePost(
  orgId: string,
  { id, scheduledAt }: z.infer<typeof reschedulePostInput>,
): Promise<PostDTO | null> {
  const existing = await getPost(orgId, id);
  if (!existing) return null;
  if (existing.status === "published" || existing.status === "publishing") {
    throw new Error("Cannot reschedule a post that is publishing or published.");
  }

  const now = new Date().toISOString();
  await db
    .update(posts)
    .set({
      scheduledAt,
      status: "scheduled",
      lastError: null,
      updatedAt: now,
    })
    .where(and(eq(posts.orgId, orgId), eq(posts.id, id)));

  await db
    .update(postTargets)
    .set({
      status: "scheduled",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(postTargets.orgId, orgId), eq(postTargets.postId, id)));

  return getPost(orgId, id);
}

export async function moveToDraft(
  orgId: string,
  { id }: z.infer<typeof postIdInput>,
): Promise<PostDTO | null> {
  const existing = await getPost(orgId, id);
  if (!existing) return null;
  if (existing.status === "publishing") {
    throw new Error("Cannot move a currently publishing post to draft.");
  }

  const now = new Date().toISOString();
  await db
    .update(posts)
    .set({
      status: "draft",
      scheduledAt: null,
      lastError: null,
      updatedAt: now,
    })
    .where(and(eq(posts.orgId, orgId), eq(posts.id, id)));

  await db
    .update(postTargets)
    .set({
      status: "draft",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(postTargets.orgId, orgId), eq(postTargets.postId, id)));

  return getPost(orgId, id);
}

export async function duplicatePost(
  orgId: string,
  userId: string,
  { id }: z.infer<typeof postIdInput>,
): Promise<PostDTO | null> {
  const existing = await getPost(orgId, id);
  if (!existing) return null;

  return savePost(orgId, userId, {
    title: existing.title ? `${existing.title} (Copy)` : null,
    status: "draft",
    scheduledAt: null,
    items: existing.items.map((item) => ({
      content: item.content,
      mediaIds: item.mediaIds,
    })),
    targets: existing.targets.map((target) => ({
      channelId: target.channelId,
      overrideContent: target.overrideContent,
    })),
  });
}

export async function deletePost(
  orgId: string,
  { id }: z.infer<typeof postIdInput>,
): Promise<{ id: string } | null> {
  const [deleted] = await db
    .delete(posts)
    .where(and(eq(posts.orgId, orgId), eq(posts.id, id)))
    .returning({ id: posts.id });
  return deleted ?? null;
}
