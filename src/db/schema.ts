import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const channelProviderValues = [
  "x",
  "linkedin",
  "threads",
  "bluesky",
  "mastodon",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "pinterest",
  "reddit",
  "discord",
  "slack",
] as const;

export const postStatusValues = [
  "draft",
  "scheduled",
  "publishing",
  "published",
  "failed",
] as const;

export const dispatchTriggerValues = [
  "cron",
  "manual",
  "publish_now",
  "retry",
] as const;

export const authTierValues = [
  "mock",
  "token",
  "gateway_oauth",
  "native_oauth",
] as const;

export const connectionStateValues = [
  "connected",
  "needs_reconnect",
  "disconnected",
] as const;

export const channels = sqliteTable(
  "channels",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    provider: text("provider", { enum: channelProviderValues }).notNull(),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    avatarUrl: text("avatar_url"),
    authTier: text("auth_tier", { enum: authTierValues })
      .notNull()
      .default("mock"),
    instanceUrl: text("instance_url"),
    gatewayProviderId: text("gateway_provider_id"),
    gatewayConnectionOwnerUserId: text("gateway_connection_owner_user_id"),
    connectionState: text("connection_state", { enum: connectionStateValues })
      .notNull()
      .default("connected"),
    lastHealthCheckAt: text("last_health_check_at"),
    lastHealthError: text("last_health_error"),
    mode: text("mode", { enum: ["mock", "live"] })
      .notNull()
      .default("mock"),
    status: text("status", { enum: ["active", "paused", "error"] })
      .notNull()
      .default("active"),
    simulateFailure: integer("simulate_failure", { mode: "boolean" })
      .notNull()
      .default(false),
    // AES-256-GCM encrypted Tier 1 secret; NEVER selected in public API responses.
    credentialsEncrypted: text("credentials_encrypted"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [index("channels_org_status_idx").on(table.orgId, table.status)],
);

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    title: text("title"),
    status: text("status", { enum: postStatusValues })
      .notNull()
      .default("draft"),
    // Stored in UTC ISO-8601 format (e.g. "2026-12-31T15:00:00.000Z")
    scheduledAt: text("scheduled_at"),
    publishedAt: text("published_at"),
    baseContent: text("base_content").notNull().default(""),
    retryCount: integer("retry_count").notNull().default(0),
    lastError: text("last_error"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("posts_org_status_scheduled_idx").on(
      table.orgId,
      table.status,
      table.scheduledAt,
    ),
  ],
);

export const postItems = sqliteTable(
  "post_items",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    content: text("content").notNull().default(""),
    mediaIdsJson: text("media_ids_json").notNull().default("[]"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("post_items_org_post_pos_idx").on(
      table.orgId,
      table.postId,
      table.position,
    ),
  ],
);

export const postTargets = sqliteTable(
  "post_targets",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    overrideContent: text("override_content"),
    status: text("status", { enum: postStatusValues })
      .notNull()
      .default("draft"),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    errorMessage: text("error_message"),
    retryCount: integer("retry_count").notNull().default(0),
    publishedAt: text("published_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("post_targets_org_post_idx").on(table.orgId, table.postId),
    index("post_targets_org_channel_idx").on(table.orgId, table.channelId),
  ],
);

export const mediaAssets = sqliteTable(
  "media_assets",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    r2Key: text("r2_key").notNull().unique(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    altText: text("alt_text"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("media_assets_org_created_idx").on(table.orgId, table.createdAt),
  ],
);

export const dispatchLogs = sqliteTable(
  "dispatch_logs",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    postTargetId: text("post_target_id").references(() => postTargets.id, {
      onDelete: "set null",
    }),
    channelId: text("channel_id").references(() => channels.id, {
      onDelete: "set null",
    }),
    provider: text("provider", { enum: channelProviderValues }).notNull(),
    trigger: text("trigger", { enum: dispatchTriggerValues }).notNull(),
    status: text("status", { enum: ["published", "failed"] }).notNull(),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    errorMessage: text("error_message"),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("dispatch_logs_org_created_idx").on(table.orgId, table.createdAt),
  ],
);

export const scheduleSlots = sqliteTable(
  "schedule_slots",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    createdByUserId: text("created_by_user_id").notNull(),
    // Null = org-wide default slot; non-null = channel-specific slot.
    channelId: text("channel_id").references(() => channels.id, {
      onDelete: "cascade",
    }),
    // 0 = Sunday .. 6 = Saturday
    dayOfWeek: integer("day_of_week").notNull(),
    // 24-hour "HH:MM" in `timezone`
    timeOfDay: text("time_of_day").notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    index("schedule_slots_org_channel_day_idx").on(
      table.orgId,
      table.channelId,
      table.dayOfWeek,
    ),
  ],
);
