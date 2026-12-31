import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { SOCIAL_PROVIDERS, type SocialProviderId } from "@/shared/providers";

/**
 * Tier 3 direct native OAuth callback hook.
 * Kept private behind the EveryApp Gateway until direct OAuth adapters are implemented.
 * (When enabling direct OAuth for a provider, configure state/PKCE verification and
 * encrypted token persistence into `channels.credentials_encrypted`.)
 */
export const Route = createFileRoute("/api/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async ({
        request,
        params,
      }: {
        request: Request;
        params: { provider: string };
      }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const provider = params.provider as SocialProviderId;
        if (!(SOCIAL_PROVIDERS as readonly string[]).includes(provider)) {
          return Response.json(
            { error: `Unknown provider "${params.provider}".` },
            { status: 404 },
          );
        }

        return Response.json(
          {
            error: "not_implemented",
            provider,
            tier: "native_oauth",
            message: `Direct native OAuth callback for "${provider}" is a Tier 3 stub. Use Tier 0 (mock), Tier 1 (token: bluesky/mastodon), or Tier 2 (Gateway OAuth: x-oauth/slack).`,
          },
          { status: 501 },
        );
      },
    },
  },
});
