import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import {
  channels,
  dispatchLogs,
  mediaAssets,
  postItems,
  postTargets,
  posts,
} from "@/db/schema";
import type { SocialProviderId } from "@/shared/providers";
import {
  ProviderReconnectError,
  type ProviderRuntimeContext,
  resolveProviderAdapter,
} from "./providers";
import {
  decryptChannelSecret,
  encryptChannelSecret,
} from "./providers/security";

export type DispatchTrigger = "cron" | "manual" | "publish_now" | "retry";

export interface DispatchRunSummary {
  processed: number;
  published: number;
  failed: number;
  skipped: number;
  results: Array<{
    postId: string;
    status: "published" | "failed" | "skipped";
    errorMessage?: string;
  }>;
}

export interface DispatchLogDTO {
  id: string;
  postId: string;
  postTitle: string | null;
  postSnippet: string;
  postTargetId: string | null;
  channelId: string | null;
  channelName: string | null;
  provider: SocialProviderId;
  trigger: DispatchTrigger;
  status: "published" | "failed";
  externalId: string | null;
  externalUrl: string | null;
  errorMessage: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface OverviewMetrics {
  totalScheduled: number;
  publishedThisWeek: number;
  failedAttention: number;
  activeChannels: number;
}

export function sanitizeErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : String(err ?? "Unknown error");
  // Redact obvious secret/token shapes and strip stack lines
  const singleLine = raw.split("\n")[0] ?? "Publish failed";
  const redacted = singleLine
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(
      /(api[_-]?key|token|secret|password)\s*[:=]\s*[^\s,;]+/gi,
      "$1=[REDACTED]",
    );
  return redacted.slice(0, 400);
}

function parseMediaIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

async function executeClaimedPost(
  post: typeof posts.$inferSelect,
  trigger: DispatchTrigger,
  runtime?: ProviderRuntimeContext,
): Promise<{ status: "published" | "failed"; errorMessage?: string }> {
  const now = new Date().toISOString();
  const [items, targets, orgChannels] = await Promise.all([
    db
      .select()
      .from(postItems)
      .where(
        and(eq(postItems.orgId, post.orgId), eq(postItems.postId, post.id)),
      ),
    db
      .select()
      .from(postTargets)
      .where(
        and(eq(postTargets.orgId, post.orgId), eq(postTargets.postId, post.id)),
      ),
    db
      .select()
      .from(channels)
      .where(eq(channels.orgId, post.orgId)),
  ]);

  const sortedItems = [...items].sort((a, b) => a.position - b.position);
  const allMediaIds = Array.from(
    new Set(sortedItems.flatMap((i) => parseMediaIds(i.mediaIdsJson))),
  );
  const mediaRows =
    allMediaIds.length > 0
      ? await db
          .select({
            id: mediaAssets.id,
            r2Key: mediaAssets.r2Key,
            filename: mediaAssets.filename,
            mimeType: mediaAssets.mimeType,
            sizeBytes: mediaAssets.sizeBytes,
            altText: mediaAssets.altText,
          })
          .from(mediaAssets)
          .where(
            and(
              eq(mediaAssets.orgId, post.orgId),
              inArray(mediaAssets.id, allMediaIds),
            ),
          )
      : [];
  const mediaMap = new Map(mediaRows.map((m) => [m.id, m]));
  const channelMap = new Map(orgChannels.map((c) => [c.id, c]));

  if (targets.length === 0) {
    const errorMessage = "No target channels configured for this post.";
    await db
      .update(posts)
      .set({
        status: "failed",
        lastError: errorMessage,
        retryCount: post.retryCount + 1,
        updatedAt: now,
      })
      .where(and(eq(posts.orgId, post.orgId), eq(posts.id, post.id)));
    return { status: "failed", errorMessage };
  }

  let anyFailure = false;
  let lastError: string | undefined;

  for (const target of targets) {
    if (target.status === "published") {
      continue;
    }

    const channel = channelMap.get(target.channelId);
    if (!channel) {
      anyFailure = true;
      lastError = "Target channel no longer exists.";
      continue;
    }

    if (channel.status !== "active") {
      const errorMessage = `Channel "${channel.name}" is ${channel.status}.`;
      anyFailure = true;
      lastError = errorMessage;
      await db
        .update(postTargets)
        .set({
          status: "failed",
          errorMessage,
          retryCount: target.retryCount + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(postTargets.orgId, post.orgId),
            eq(postTargets.id, target.id),
          ),
        );
      await db.insert(dispatchLogs).values({
        id: crypto.randomUUID(),
        orgId: post.orgId,
        postId: post.id,
        postTargetId: target.id,
        channelId: channel.id,
        provider: channel.provider,
        trigger,
        status: "failed",
        errorMessage,
        latencyMs: 0,
        createdAt: now,
      });
      continue;
    }

    const payloadItems =
      sortedItems.length > 0
        ? sortedItems.map((item, idx) => ({
            position: item.position,
            content:
              idx === 0 && target.overrideContent
                ? target.overrideContent
                : item.content,
            media: parseMediaIds(item.mediaIdsJson)
              .map((mid) => mediaMap.get(mid))
              .filter((m): m is NonNullable<typeof m> => Boolean(m)),
          }))
        : [
            {
              position: 0,
              content: target.overrideContent ?? post.baseContent,
              media: [],
            },
          ];

    const startedAt = Date.now();
    try {
      let decryptedSecret: string | undefined;
      if (
        (channel.authTier === "token" || channel.authTier === "native_oauth") &&
        channel.credentialsEncrypted
      ) {
        decryptedSecret = await decryptChannelSecret(
          channel.credentialsEncrypted,
          runtime?.env,
        );
      }

      const adapter = resolveProviderAdapter(channel.provider, channel.authTier);
      const result = await adapter.publishPost(
        {
          id: channel.id,
          orgId: channel.orgId,
          provider: channel.provider,
          name: channel.name,
          handle: channel.handle,
          authTier: channel.authTier,
          mode: channel.mode,
          status: channel.status,
          simulateFailure: channel.simulateFailure,
          instanceUrl: channel.instanceUrl,
          gatewayProviderId: channel.gatewayProviderId,
          gatewayConnectionOwnerUserId: channel.gatewayConnectionOwnerUserId,
          decryptedSecret,
        },
        {
          postId: post.id,
          items: payloadItems,
        },
        {
          ...runtime,
          isBackground: runtime?.isBackground ?? trigger === "cron",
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
              .where(
                and(
                  eq(channels.orgId, post.orgId),
                  eq(channels.id, channel.id),
                ),
              );
          },
        },
      );
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const finishedAt = new Date().toISOString();

      await db
        .update(postTargets)
        .set({
          status: "published",
          externalId: result.externalId,
          externalUrl: result.url ?? null,
          errorMessage: null,
          publishedAt: finishedAt,
          updatedAt: finishedAt,
        })
        .where(
          and(
            eq(postTargets.orgId, post.orgId),
            eq(postTargets.id, target.id),
          ),
        );

      await db.insert(dispatchLogs).values({
        id: crypto.randomUUID(),
        orgId: post.orgId,
        postId: post.id,
        postTargetId: target.id,
        channelId: channel.id,
        provider: channel.provider,
        trigger,
        status: "published",
        externalId: result.externalId,
        externalUrl: result.url ?? null,
        errorMessage: null,
        latencyMs,
        createdAt: finishedAt,
      });
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const finishedAt = new Date().toISOString();
      const errorMessage = sanitizeErrorMessage(err);
      anyFailure = true;
      lastError = errorMessage;

      if (err instanceof ProviderReconnectError && err.needsReconnect) {
        await db
          .update(channels)
          .set({
            connectionState: "needs_reconnect",
            lastHealthCheckAt: finishedAt,
            lastHealthError: errorMessage,
            updatedAt: finishedAt,
          })
          .where(
            and(eq(channels.orgId, post.orgId), eq(channels.id, channel.id)),
          );
      }

      await db
        .update(postTargets)
        .set({
          status: "failed",
          errorMessage,
          retryCount: target.retryCount + 1,
          updatedAt: finishedAt,
        })
        .where(
          and(
            eq(postTargets.orgId, post.orgId),
            eq(postTargets.id, target.id),
          ),
        );

      await db.insert(dispatchLogs).values({
        id: crypto.randomUUID(),
        orgId: post.orgId,
        postId: post.id,
        postTargetId: target.id,
        channelId: channel.id,
        provider: channel.provider,
        trigger,
        status: "failed",
        errorMessage,
        latencyMs,
        createdAt: finishedAt,
      });
    }
  }

  const finalNow = new Date().toISOString();
  if (anyFailure) {
    await db
      .update(posts)
      .set({
        status: "failed",
        lastError: lastError ?? "One or more channels failed to publish.",
        retryCount: post.retryCount + 1,
        updatedAt: finalNow,
      })
      .where(and(eq(posts.orgId, post.orgId), eq(posts.id, post.id)));
    return { status: "failed", errorMessage: lastError };
  }

  await db
    .update(posts)
    .set({
      status: "published",
      publishedAt: finalNow,
      lastError: null,
      updatedAt: finalNow,
    })
    .where(and(eq(posts.orgId, post.orgId), eq(posts.id, post.id)));
  return { status: "published" };
}

/**
 * Idempotently dispatches due scheduled posts (`status = 'scheduled' AND scheduledAt <= now`).
 * Each post is atomically transitioned to `publishing` before invoking any adapter.
 */
export async function dispatchDuePosts(options?: {
  orgId?: string;
  trigger?: DispatchTrigger;
  now?: string;
  limit?: number;
  runtime?: ProviderRuntimeContext;
}): Promise<DispatchRunSummary> {
  const nowIso = options?.now ?? new Date().toISOString();
  const trigger = options?.trigger ?? "manual";
  const limit = options?.limit ?? 50;

  const conditions = [
    eq(posts.status, "scheduled"),
    lte(posts.scheduledAt, nowIso),
  ];
  if (options?.orgId) {
    conditions.push(eq(posts.orgId, options.orgId));
  }

  const due = await db
    .select()
    .from(posts)
    .where(and(...conditions))
    .limit(limit);

  const summary: DispatchRunSummary = {
    processed: 0,
    published: 0,
    failed: 0,
    skipped: 0,
    results: [],
  };

  for (const candidate of due) {
    const [claimed] = await db
      .update(posts)
      .set({ status: "publishing", updatedAt: nowIso })
      .where(
        and(
          eq(posts.orgId, candidate.orgId),
          eq(posts.id, candidate.id),
          eq(posts.status, "scheduled"),
        ),
      )
      .returning();

    if (!claimed) {
      summary.skipped += 1;
      summary.results.push({ postId: candidate.id, status: "skipped" });
      continue;
    }

    summary.processed += 1;
    const outcome = await executeClaimedPost(claimed, trigger, options?.runtime);
    if (outcome.status === "published") {
      summary.published += 1;
    } else {
      summary.failed += 1;
    }
    summary.results.push({
      postId: claimed.id,
      status: outcome.status,
      errorMessage: outcome.errorMessage,
    });
  }

  return summary;
}

/**
 * Publishes or retries a specific post immediately, atomically transitioning it
 * from `draft`, `scheduled`, or `failed` -> `publishing`.
 */
export async function publishPostNow(
  orgId: string,
  postId: string,
  trigger: DispatchTrigger = "publish_now",
  runtime?: ProviderRuntimeContext,
): Promise<{ status: "published" | "failed"; errorMessage?: string }> {
  const nowIso = new Date().toISOString();
  const [claimed] = await db
    .update(posts)
    .set({ status: "publishing", updatedAt: nowIso })
    .where(
      and(
        eq(posts.orgId, orgId),
        eq(posts.id, postId),
        inArray(posts.status, ["draft", "scheduled", "failed"]),
      ),
    )
    .returning();

  if (!claimed) {
    throw new Error(
      "Post cannot be published right now (missing, already publishing, or already published).",
    );
  }

  return executeClaimedPost(claimed, trigger, runtime);
}

export async function listDispatchLogs(
  orgId: string,
  limit = 100,
): Promise<DispatchLogDTO[]> {
  const [logs, orgPosts, orgChannels] = await Promise.all([
    db
      .select()
      .from(dispatchLogs)
      .where(eq(dispatchLogs.orgId, orgId))
      .orderBy(desc(dispatchLogs.createdAt))
      .limit(limit),
    db
      .select({
        id: posts.id,
        title: posts.title,
        baseContent: posts.baseContent,
      })
      .from(posts)
      .where(eq(posts.orgId, orgId)),
    db
      .select({ id: channels.id, name: channels.name })
      .from(channels)
      .where(eq(channels.orgId, orgId)),
  ]);

  const postMap = new Map(orgPosts.map((p) => [p.id, p]));
  const channelMap = new Map(orgChannels.map((c) => [c.id, c]));

  return logs.map((log) => {
    const post = postMap.get(log.postId);
    const channel = log.channelId ? channelMap.get(log.channelId) : undefined;
    return {
      id: log.id,
      postId: log.postId,
      postTitle: post?.title ?? null,
      postSnippet: (post?.baseContent ?? "").slice(0, 120),
      postTargetId: log.postTargetId,
      channelId: log.channelId,
      channelName: channel?.name ?? null,
      provider: log.provider,
      trigger: log.trigger,
      status: log.status,
      externalId: log.externalId,
      externalUrl: log.externalUrl,
      errorMessage: log.errorMessage,
      latencyMs: log.latencyMs,
      createdAt: log.createdAt,
    };
  });
}

export async function getOverviewMetrics(
  orgId: string,
): Promise<OverviewMetrics> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [orgPosts, orgChannels] = await Promise.all([
    db
      .select({
        status: posts.status,
        publishedAt: posts.publishedAt,
      })
      .from(posts)
      .where(eq(posts.orgId, orgId)),
    db
      .select({ status: channels.status })
      .from(channels)
      .where(eq(channels.orgId, orgId)),
  ]);

  return {
    totalScheduled: orgPosts.filter((p) => p.status === "scheduled").length,
    publishedThisWeek: orgPosts.filter(
      (p) =>
        p.status === "published" &&
        p.publishedAt !== null &&
        p.publishedAt >= weekAgo,
    ).length,
    failedAttention: orgPosts.filter((p) => p.status === "failed").length,
    activeChannels: orgChannels.filter((c) => c.status === "active").length,
  };
}
