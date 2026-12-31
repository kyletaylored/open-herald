import { ToolError, defineTools } from "@every-app/sdk/server";
import { z } from "zod";
import * as channels from "@/server/channels";
import * as dispatch from "@/server/dispatch";
import * as posts from "@/server/posts";
import * as scheduleSlots from "@/server/scheduleSlots";

export const tools = defineTools(
  {
    list_channels: {
      description: "List connected social channels in the organization.",
      risk: "read",
      input: z.object({}).strict(),
      handler: (_input, { user }) => channels.listChannels(user.orgId),
    },
    list_posts: {
      description:
        "List scheduled, draft, published, or failed posts with optional filters.",
      risk: "read",
      input: posts.listPostsInput,
      handler: (input, { user }) => posts.listPosts(user.orgId, input),
    },
    create_draft_post: {
      description: "Create a draft social media post (with optional thread items).",
      risk: "write",
      idempotent: false,
      input: z
        .object({
          title: z.string().trim().max(140).nullable().optional(),
          content: z.string().trim().min(1).max(10000),
          channelIds: z.array(z.string().uuid()).max(25).default([]),
        })
        .strict(),
      handler: (input, { user }) =>
        posts.savePost(user.orgId, user.id, {
          title: input.title ?? null,
          status: "draft",
          scheduledAt: null,
          items: [{ content: input.content, mediaIds: [] }],
          targets: input.channelIds.map((channelId) => ({ channelId })),
        }),
    },
    schedule_post: {
      description: "Schedule an existing post for a UTC ISO-8601 timestamp.",
      risk: "write",
      idempotent: true,
      input: posts.reschedulePostInput,
      handler: async (input, { user }) =>
        (await posts.reschedulePost(user.orgId, input)) ??
        raise("No post found with that id."),
    },
    run_dispatch: {
      description: "Run the due-post dispatch engine for the organization now.",
      risk: "write",
      idempotent: true,
      input: z.object({}).strict(),
      handler: (_input, { user }) =>
        dispatch.dispatchDuePosts({ orgId: user.orgId, trigger: "manual" }),
    },
    delete_post: {
      description: "Delete a post permanently.",
      risk: "write",
      destructive: true,
      input: posts.postIdInput,
      handler: async (input, { user }) =>
        (await posts.deletePost(user.orgId, input)) ??
        raise("No post found with that id."),
    },
    list_schedule_slots: {
      description:
        "List recurring weekly posting time slots for the organization.",
      risk: "read",
      input: z.object({}).strict(),
      handler: (_input, { user }) =>
        scheduleSlots.listScheduleSlots(user.orgId),
    },
    get_next_open_slot: {
      description:
        "Calculate the next open UTC posting slot for the organization or a specific channel.",
      risk: "read",
      input: scheduleSlots.nextSlotInput,
      handler: (input, { user }) =>
        scheduleSlots.computeNextOpenSlotUtc(user.orgId, {
          channelId: input?.channelId ?? null,
          after: input?.after ? new Date(input.after) : undefined,
        }),
    },
  },
  {
    instructions:
      "Never guess channel or post IDs: call list_channels or list_posts first.",
  },
);

function raise(message: string): never {
  throw new ToolError(message);
}
