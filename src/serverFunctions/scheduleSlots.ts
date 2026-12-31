import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as scheduleSlots from "@/server/scheduleSlots";

export const getScheduleSlots = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) =>
    scheduleSlots.listScheduleSlots(context.user.orgId),
  );

export const createScheduleSlot = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) =>
    scheduleSlots.createScheduleSlotInput.parse(data),
  )
  .handler(({ data, context }) =>
    scheduleSlots.createScheduleSlot(
      context.user.orgId,
      context.user.id,
      data,
    ),
  );

export const toggleScheduleSlot = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) =>
    scheduleSlots.toggleScheduleSlotInput.parse(data),
  )
  .handler(({ data, context }) =>
    scheduleSlots.toggleScheduleSlot(context.user.orgId, data),
  );

export const deleteScheduleSlot = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) =>
    scheduleSlots.deleteScheduleSlotInput.parse(data),
  )
  .handler(({ data, context }) =>
    scheduleSlots.deleteScheduleSlot(context.user.orgId, data),
  );

export const getNextOpenSlot = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => scheduleSlots.nextSlotInput.parse(data))
  .handler(({ data, context }) =>
    scheduleSlots.computeNextOpenSlotUtc(context.user.orgId, {
      channelId: data?.channelId ?? null,
      after: data?.after ? new Date(data.after) : undefined,
    }),
  );
