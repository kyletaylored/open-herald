import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as channels from "@/server/channels";

export const getChannels = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => channels.listChannels(context.user.orgId));

export const createChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.createChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.createChannel(context.user.orgId, context.user.id, data),
  );

export const updateChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.updateChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.updateChannel(context.user.orgId, data),
  );

export const deleteChannel = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => channels.deleteChannelInput.parse(data))
  .handler(({ data, context }) =>
    channels.deleteChannel(context.user.orgId, data),
  );
