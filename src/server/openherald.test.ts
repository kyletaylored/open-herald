import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const testDb = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return testDb.current;
  },
}));

const channels = await import("./channels");
const media = await import("./media");
const posts = await import("./posts");
const dispatch = await import("./dispatch");

const TEST_ENV = {
  EVERYAPP_DEV: "1",
  OPEN_HERALD_CREDENTIAL_KEY: "vitest-aes-key-open-herald-3-tier",
};

beforeAll(async () => {
  const db = drizzle(createClient({ url: ":memory:" }), { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  });
  testDb.current = db;
});

describe("OpenHerald multi-tenancy & dispatch", () => {
  it("isolates channels, Tier 1 token secrets, posts, media, and dispatch logs by orgId", async () => {
    const chA = await channels.createChannel(
      "org-a",
      "user-a",
      {
        provider: "bluesky",
        authTier: "token",
        name: "Org A Bluesky",
        handle: "orga.bsky.social",
        instanceUrl: "https://bsky.social",
        accessSecret: "super-secret-app-password",
      },
      TEST_ENV,
    );
    const chB = await channels.createChannel("org-b", "user-b", {
      provider: "x",
      authTier: "mock",
      name: "Org B X",
      handle: "orgb",
    });

    // Secret & internal columns must never be returned to callers
    expect(Object.keys(chA)).not.toContain("credentialsEncrypted");
    expect(Object.keys(chA)).not.toContain("gatewayConnectionOwnerUserId");
    expect(JSON.stringify(chA)).not.toContain("super-secret-app-password");

    expect(await channels.listChannels("org-a")).toEqual([chA]);
    expect(await channels.listChannels("org-b")).toEqual([chB]);
    expect(await channels.getChannel("org-b", chA.id)).toBeNull();
    expect(await channels.deleteChannel("org-b", { id: chA.id })).toBeNull();
    await expect(
      channels.checkChannelHealth("org-b", chA.id, { env: TEST_ENV }),
    ).rejects.toThrow("Channel not found");

    const assetA = await media.createMediaAssetRecord("org-a", "user-a", {
      id: crypto.randomUUID(),
      r2Key: `org-a/${crypto.randomUUID()}.png`,
      filename: "banner.png",
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    expect(await media.getMediaAsset("org-b", assetA.id)).toBeNull();
    expect(await media.listMediaAssets("org-b")).toEqual([]);

    // Org B cannot attach Org A's channel or media
    await expect(
      posts.savePost("org-b", "user-b", {
        title: "Cross-org attempt",
        status: "draft",
        items: [{ content: "Nope", mediaIds: [] }],
        targets: [{ channelId: chA.id }],
      }),
    ).rejects.toThrow("channels");

    await expect(
      posts.savePost("org-b", "user-b", {
        title: "Cross-org media attempt",
        status: "draft",
        items: [{ content: "Nope", mediaIds: [assetA.id] }],
        targets: [{ channelId: chB.id }],
      }),
    ).rejects.toThrow("media");

    const postA = await posts.savePost("org-a", "user-a", {
      title: "Launch Post",
      status: "draft",
      items: [{ content: "Hello from Org A!", mediaIds: [assetA.id] }],
      targets: [{ channelId: chA.id }],
    });
    expect(await posts.getPost("org-b", postA.id)).toBeNull();
    expect(await posts.deletePost("org-b", { id: postA.id })).toBeNull();
    expect(
      await posts.duplicatePost("org-b", "user-b", { id: postA.id }),
    ).toBeNull();
    expect(await posts.listPosts("org-b")).toEqual([]);
  });

  it("handles schedule -> dispatch -> published and prevents double-publish", async () => {
    const ch = await channels.createChannel("org-flow", "u1", {
      provider: "threads",
      authTier: "mock",
      name: "Threads Flow",
      handle: "flow",
    });

    const pastUtc = new Date(Date.now() - 60_000).toISOString();
    const scheduled = await posts.savePost("org-flow", "u1", {
      title: "Due Post",
      status: "scheduled",
      scheduledAt: pastUtc,
      items: [{ content: "Shipped today!", mediaIds: [] }],
      targets: [{ channelId: ch.id }],
    });

    const run1 = await dispatch.dispatchDuePosts({
      orgId: "org-flow",
      trigger: "cron",
    });
    expect(run1.processed).toBe(1);
    expect(run1.published).toBe(1);
    expect(run1.failed).toBe(0);

    // Second dispatch must be idempotent (0 due posts left)
    const run2 = await dispatch.dispatchDuePosts({
      orgId: "org-flow",
      trigger: "cron",
    });
    expect(run2.processed).toBe(0);

    const after = await posts.getPost("org-flow", scheduled.id);
    expect(after?.status).toBe("published");
    expect(after?.targets[0]?.externalId).toMatch(/^mock_threads_/);

    const logs = await dispatch.listDispatchLogs("org-flow");
    expect(logs.length).toBe(1);
    expect(logs[0]?.status).toBe("published");
  });

  it("records sanitized failures with retryCount and allows retry after fix", async () => {
    const ch = await channels.createChannel("org-fail", "u1", {
      provider: "x",
      authTier: "mock",
      name: "Flaky X",
      handle: "flaky",
      simulateFailure: true,
    });

    const post = await posts.savePost("org-fail", "u1", {
      title: "Fail Test",
      status: "draft",
      items: [{ content: "Testing error path", mediaIds: [] }],
      targets: [{ channelId: ch.id }],
    });

    const first = await dispatch.publishPostNow(
      "org-fail",
      post.id,
      "publish_now",
    );
    expect(first.status).toBe("failed");

    let reloaded = await posts.getPost("org-fail", post.id);
    expect(reloaded?.status).toBe("failed");
    expect(reloaded?.retryCount).toBe(1);
    expect(reloaded?.lastError).toContain("Simulated failure");

    // Disable simulated failure and retry
    await channels.updateChannel("org-fail", {
      id: ch.id,
      simulateFailure: false,
    });
    const retry = await dispatch.publishPostNow("org-fail", post.id, "retry");
    expect(retry.status).toBe("published");

    reloaded = await posts.getPost("org-fail", post.id);
    expect(reloaded?.status).toBe("published");

    const copy = await posts.duplicatePost("org-fail", "u1", { id: post.id });
    expect(copy?.status).toBe("draft");
    expect(copy?.title).toBe("Fail Test (Copy)");

    const metrics = await dispatch.getOverviewMetrics("org-fail");
    expect(metrics.publishedThisWeek).toBeGreaterThanOrEqual(1);
    expect(metrics.activeChannels).toBe(1);

    expect(
      dispatch.sanitizeErrorMessage(
        new Error("Auth failed: Bearer secret_token_123 api_key=abc999\nstack"),
      ),
    ).toBe("Auth failed: Bearer [REDACTED] api_key=[REDACTED]");
  });
});
