import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as posts from "@/server/posts";

export const getPosts = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.listPostsInput.parse(data))
  .handler(({ data, context }) => posts.listPosts(context.user.orgId, data));

export const getPost = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.postIdInput.parse(data))
  .handler(({ data, context }) => posts.getPost(context.user.orgId, data.id));

export const savePost = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.savePostInput.parse(data))
  .handler(({ data, context }) =>
    posts.savePost(context.user.orgId, context.user.id, data),
  );

export const reschedulePost = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.reschedulePostInput.parse(data))
  .handler(({ data, context }) =>
    posts.reschedulePost(context.user.orgId, data),
  );

export const moveToDraft = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.postIdInput.parse(data))
  .handler(({ data, context }) => posts.moveToDraft(context.user.orgId, data));

export const duplicatePost = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.postIdInput.parse(data))
  .handler(({ data, context }) =>
    posts.duplicatePost(context.user.orgId, context.user.id, data),
  );

export const deletePost = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => posts.postIdInput.parse(data))
  .handler(({ data, context }) => posts.deletePost(context.user.orgId, data));
