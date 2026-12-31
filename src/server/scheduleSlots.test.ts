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
const posts = await import("./posts");
const slots = await import("./scheduleSlots");

beforeAll(async () => {
  const db = drizzle(createClient({ url: ":memory:" }), { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  });
  testDb.current = db;
});

describe("scheduleSlots", () => {
  it("isolates slots by orgId and rejects cross-org channel attachment", async () => {
    const chA = await channels.createChannel("org-slot-a", "u-a", {
      provider: "x",
      authTier: "mock",
      name: "Org A X",
      handle: "orga",
    });

    const slot = await slots.createScheduleSlot("org-slot-a", "u-a", {
      channelId: chA.id,
      dayOfWeek: 1, // Monday
      timeOfDay: "09:00",
      timezone: "UTC",
    });

    expect(await slots.listScheduleSlots("org-slot-a")).toEqual([slot]);
    expect(await slots.listScheduleSlots("org-slot-b")).toEqual([]);
    expect(
      await slots.toggleScheduleSlot("org-slot-b", {
        id: slot.id,
        enabled: false,
      }),
    ).toBeNull();
    expect(
      await slots.deleteScheduleSlot("org-slot-b", { id: slot.id }),
    ).toBeNull();

    await expect(
      slots.createScheduleSlot("org-slot-b", "u-b", {
        channelId: chA.id,
        dayOfWeek: 2,
        timeOfDay: "10:00",
        timezone: "UTC",
      }),
    ).rejects.toThrow("Channel not found".replace("Channel", "Target channel"));
  });

  it("computes next open UTC slot and skips occupied times", async () => {
    // 2027-01-04 is a Monday (dayOfWeek = 1)
    const after = new Date("2027-01-04T08:00:00.000Z");

    await slots.createScheduleSlot("org-next", "u1", {
      channelId: null,
      dayOfWeek: 1, // Monday
      timeOfDay: "09:00",
      timezone: "UTC",
    });
    await slots.createScheduleSlot("org-next", "u1", {
      channelId: null,
      dayOfWeek: 2, // Tuesday
      timeOfDay: "14:30",
      timezone: "UTC",
    });

    const first = await slots.computeNextOpenSlotUtc("org-next", { after });
    expect(first?.scheduledAt).toBe("2027-01-04T09:00:00.000Z");

    // Schedule a post occupying Monday 09:00 UTC -> next open slot skips to Tuesday 14:30 UTC
    await posts.savePost("org-next", "u1", {
      title: "Occupied",
      status: "scheduled",
      scheduledAt: first!.scheduledAt,
      items: [{ content: "Already scheduled", mediaIds: [] }],
      targets: [
        {
          channelId: (
            await channels.createChannel("org-next", "u1", {
              provider: "x",
              authTier: "mock",
              name: "X",
              handle: "x",
            })
          ).id,
        },
      ],
    });

    const second = await slots.computeNextOpenSlotUtc("org-next", { after });
    expect(second?.scheduledAt).toBe("2027-01-05T14:30:00.000Z");
  });
});
