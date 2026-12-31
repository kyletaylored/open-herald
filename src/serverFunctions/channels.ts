import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as channels from "@/server/channels";
import { getNativeOAuthConfigStatuses } from "@/server/providers/oauth-core";

export const getChannels = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => channels.listChannels(context.user.orgId));

export const getGatewayStatuses = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(() =>
    channels.getGatewayProviderStatuses(env as unknown as Record<string, unknown>),
  );

export const getNativeOAuthStatuses = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(() =>
    getNativeOAuthConfigStatuses(env as unknown as Record<string, unknown>),
  );

export const createChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.createChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.createChannel(
      context.user.orgId,
      context.user.id,
      data,
      env as unknown as Record<string, unknown>,
    ),
  );

export const updateChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.updateChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.updateChannel(
      context.user.orgId,
      data,
      env as unknown as Record<string, unknown>,
    ),
  );

export const checkChannelHealth = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.channelIdInput.parse(data))
  .handler(({ data, context }) =>
    channels.checkChannelHealth(context.user.orgId, data.id, {
      env: env as unknown as Record<string, unknown>,
      mediaBucket: env.MEDIA,
    }),
  );

export const deleteChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.deleteChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.deleteChannel(context.user.orgId, data),
  );
