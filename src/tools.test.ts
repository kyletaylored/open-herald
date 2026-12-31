import { fileURLToPath } from "node:url";
import { callTool, listTools, testEnv } from "@every-app/sdk/testing";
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

const { tools } = await import("./tools");

const env = testEnv({ appId: "open-herald" });
const alice = {
  id: "alice",
  email: "alice@example.com",
  orgId: "org-1",
  orgRole: "owner" as const,
};
const bob = {
  id: "bob",
  email: "bob@example.com",
  orgId: "org-2",
  orgRole: "owner" as const,
};

function unwrapResult<T>(
  response: Awaited<ReturnType<typeof callTool>>,
): T {
  if ("error" in response) {
    throw new Error(response.error.message);
  }
  if (response.result.structuredContent !== undefined) {
    return response.result.structuredContent as T;
  }
  const firstText = response.result.content.find(
    (block): block is { type: "text"; text: string } =>
      block.type === "text" && typeof block.text === "string",
  );
  if (!firstText) {
    throw new Error("Tool returned no text or structured content.");
  }
  return JSON.parse(firstText.text) as T;
}

beforeAll(async () => {
  const db = drizzle(createClient({ url: ":memory:" }), { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
  });
  testDb.current = db;
});

describe("OpenHerald AI tools", () => {
  it("lists expected tools with honest risk metadata", async () => {
    const listed = await listTools(tools, { env });
    const byName = new Map(listed.tools.map((t) => [t.name, t]));
    expect(byName.get("list_channels")?.risk).toBe("read");
    expect(byName.get("list_posts")?.risk).toBe("read");
    expect(byName.get("create_draft_post")?.risk).toBe("write");
    expect(byName.get("delete_post")?.annotations?.destructiveHint).toBe(true);
  });

  it("scopes tool operations to the caller organization", async () => {
    const created = unwrapResult<{ id: string; title: string }>(
      await callTool(
        tools,
        "create_draft_post",
        { title: "Hello", content: "Draft via tool", channelIds: [] },
        { user: alice, env },
      ),
    );

    const alicePosts = unwrapResult<Array<{ id: string }>>(
      await callTool(tools, "list_posts", {}, { user: alice, env }),
    );
    const bobPosts = unwrapResult<Array<{ id: string }>>(
      await callTool(tools, "list_posts", {}, { user: bob, env }),
    );

    expect(alicePosts.map((p) => p.id)).toEqual([created.id]);
    expect(bobPosts).toEqual([]);

    const bobDelete = await callTool(
      tools,
      "delete_post",
      { id: created.id },
      { user: bob, env },
    );
    expect("error" in bobDelete || bobDelete.result.isError).toBe(true);

    const aliceDelete = await callTool(
      tools,
      "delete_post",
      { id: created.id },
      { user: alice, env },
    );
    expect("error" in aliceDelete).toBe(false);
  });
});
