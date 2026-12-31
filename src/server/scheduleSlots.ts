import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { channels, posts, scheduleSlots } from "@/db/schema";

export interface ScheduleSlotDTO {
  id: string;
  channelId: string | null;
  channelName: string | null;
  dayOfWeek: number;
  timeOfDay: string;
  timezone: string;
  enabled: boolean;
  createdAt: string;
}

export interface NextOpenSlotResult {
  scheduledAt: string;
  slotId: string;
  timezone: string;
  dayOfWeek: number;
  timeOfDay: string;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const createScheduleSlotInput = z
  .object({
    channelId: z.string().uuid().nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6),
    timeOfDay: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in 24-hour HH:MM format."),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .default("UTC")
      .refine(isValidTimeZone, "Invalid IANA timezone."),
  })
  .strict();

export const toggleScheduleSlotInput = z
  .object({
    id: z.string().uuid(),
    enabled: z.boolean(),
  })
  .strict();

export const deleteScheduleSlotInput = z
  .object({ id: z.string().uuid() })
  .strict();

export const nextSlotInput = z
  .object({
    channelId: z.string().uuid().nullable().optional(),
    after: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .optional();

export async function listScheduleSlots(
  orgId: string,
): Promise<ScheduleSlotDTO[]> {
  const [slotRows, orgChannels] = await Promise.all([
    db
      .select()
      .from(scheduleSlots)
      .where(eq(scheduleSlots.orgId, orgId))
      .orderBy(
        asc(scheduleSlots.dayOfWeek),
        asc(scheduleSlots.timeOfDay),
        asc(scheduleSlots.id),
      ),
    db
      .select({ id: channels.id, name: channels.name })
      .from(channels)
      .where(eq(channels.orgId, orgId)),
  ]);
  const channelMap = new Map(orgChannels.map((c) => [c.id, c.name]));

  return slotRows.map((row) => ({
    id: row.id,
    channelId: row.channelId,
    channelName: row.channelId ? (channelMap.get(row.channelId) ?? null) : null,
    dayOfWeek: row.dayOfWeek,
    timeOfDay: row.timeOfDay,
    timezone: row.timezone,
    enabled: row.enabled,
    createdAt: row.createdAt,
  }));
}

export async function createScheduleSlot(
  orgId: string,
  userId: string,
  input: z.infer<typeof createScheduleSlotInput>,
): Promise<ScheduleSlotDTO> {
  let channelName: string | null = null;
  if (input.channelId) {
    const [ch] = await db
      .select({ id: channels.id, name: channels.name })
      .from(channels)
      .where(and(eq(channels.orgId, orgId), eq(channels.id, input.channelId)));
    if (!ch) {
      throw new Error("Target channel not found.");
    }
    channelName = ch.name;
  }

  const now = new Date().toISOString();
  const [row] = await db
    .insert(scheduleSlots)
    .values({
      id: crypto.randomUUID(),
      orgId,
      createdByUserId: userId,
      channelId: input.channelId ?? null,
      dayOfWeek: input.dayOfWeek,
      timeOfDay: input.timeOfDay,
      timezone: input.timezone,
      enabled: true,
      createdAt: now,
    })
    .returning();

  return {
    id: row!.id,
    channelId: row!.channelId,
    channelName,
    dayOfWeek: row!.dayOfWeek,
    timeOfDay: row!.timeOfDay,
    timezone: row!.timezone,
    enabled: row!.enabled,
    createdAt: row!.createdAt,
  };
}

export async function toggleScheduleSlot(
  orgId: string,
  input: z.infer<typeof toggleScheduleSlotInput>,
): Promise<ScheduleSlotDTO | null> {
  const [row] = await db
    .update(scheduleSlots)
    .set({ enabled: input.enabled })
    .where(and(eq(scheduleSlots.orgId, orgId), eq(scheduleSlots.id, input.id)))
    .returning();
  if (!row) return null;

  let channelName: string | null = null;
  if (row.channelId) {
    const [ch] = await db
      .select({ name: channels.name })
      .from(channels)
      .where(and(eq(channels.orgId, orgId), eq(channels.id, row.channelId)));
    channelName = ch?.name ?? null;
  }

  return {
    id: row.id,
    channelId: row.channelId,
    channelName,
    dayOfWeek: row.dayOfWeek,
    timeOfDay: row.timeOfDay,
    timezone: row.timezone,
    enabled: row.enabled,
    createdAt: row.createdAt,
  };
}

export async function deleteScheduleSlot(
  orgId: string,
  input: z.infer<typeof deleteScheduleSlotInput>,
): Promise<{ id: string } | null> {
  const [row] = await db
    .delete(scheduleSlots)
    .where(and(eq(scheduleSlots.orgId, orgId), eq(scheduleSlots.id, input.id)))
    .returning({ id: scheduleSlots.id });
  return row ?? null;
}

function getZonedDateParts(
  date: Date,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hourRaw = Number(map.hour ?? "0");
  return {
    year: Number(map.year ?? "1970"),
    month: Number(map.month ?? "1"),
    day: Number(map.day ?? "1"),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(map.minute ?? "0"),
    second: Number(map.second ?? "0"),
    dayOfWeek: weekdayMap[map.weekday ?? "Sun"] ?? 0,
  };
}

/**
 * Converts a local calendar date + wall clock time in `timeZone` to an exact UTC Date
 * using Intl offset calculation (handles DST transitions accurately with zero deps).
 */
function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const zonedAtGuess = getZonedDateParts(utcGuess, timeZone);
  const guessAsUtc = Date.UTC(
    zonedAtGuess.year,
    zonedAtGuess.month - 1,
    zonedAtGuess.day,
    zonedAtGuess.hour,
    zonedAtGuess.minute,
    0,
    0,
  );
  const offsetMs = guessAsUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

/**
 * Computes the next available UTC slot for an organization (or specific channel),
 * scanning forward up to 28 days and skipping slots occupied by already-scheduled posts.
 */
export async function computeNextOpenSlotUtc(
  orgId: string,
  options?: { channelId?: string | null; after?: Date },
): Promise<NextOpenSlotResult | null> {
  const after = options?.after ?? new Date();
  const afterMs = after.getTime();
  const afterIso = after.toISOString();

  let activeSlots: Array<typeof scheduleSlots.$inferSelect> = [];
  if (options?.channelId) {
    activeSlots = await db
      .select()
      .from(scheduleSlots)
      .where(
        and(
          eq(scheduleSlots.orgId, orgId),
          eq(scheduleSlots.channelId, options.channelId),
          eq(scheduleSlots.enabled, true),
        ),
      );
  }

  // Fallback to org-wide default slots if no channel-specific slots are configured.
  if (activeSlots.length === 0) {
    activeSlots = await db
      .select()
      .from(scheduleSlots)
      .where(
        and(
          eq(scheduleSlots.orgId, orgId),
          isNull(scheduleSlots.channelId),
          eq(scheduleSlots.enabled, true),
        ),
      );
  }

  if (activeSlots.length === 0) {
    return null;
  }

  const upcomingPosts = await db
    .select({ scheduledAt: posts.scheduledAt })
    .from(posts)
    .where(
      and(
        eq(posts.orgId, orgId),
        eq(posts.status, "scheduled"),
        gte(posts.scheduledAt, afterIso),
      ),
    );
  const occupiedMs = upcomingPosts
    .map((p) => (p.scheduledAt ? Date.parse(p.scheduledAt) : NaN))
    .filter((ms) => Number.isFinite(ms));

  const isOccupied = (candidateMs: number) =>
    occupiedMs.some((ms) => Math.abs(ms - candidateMs) < 60_000);

  let best: NextOpenSlotResult | null = null;
  let bestMs = Infinity;

  for (const slot of activeSlots) {
    const [hourStr, minStr] = slot.timeOfDay.split(":");
    const hour = Number(hourStr ?? "0");
    const minute = Number(minStr ?? "0");
    const baseParts = getZonedDateParts(after, slot.timezone);

    for (let dayOffset = 0; dayOffset <= 28; dayOffset++) {
      const targetCalendar = new Date(
        Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day + dayOffset),
      );
      if (targetCalendar.getUTCDay() !== slot.dayOfWeek) continue;

      const candidate = zonedWallTimeToUtc(
        targetCalendar.getUTCFullYear(),
        targetCalendar.getUTCMonth() + 1,
        targetCalendar.getUTCDate(),
        hour,
        minute,
        slot.timezone,
      );
      const ms = candidate.getTime();
      if (ms <= afterMs + 30_000) continue;
      if (isOccupied(ms)) continue;

      if (ms < bestMs) {
        bestMs = ms;
        best = {
          scheduledAt: candidate.toISOString(),
          slotId: slot.id,
          timezone: slot.timezone,
          dayOfWeek: slot.dayOfWeek,
          timeOfDay: slot.timeOfDay,
        };
      }
      break;
    }
  }

  return best;
}
