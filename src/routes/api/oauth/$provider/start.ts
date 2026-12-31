import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import {
  NATIVE_OAUTH_PROVIDERS,
  buildAuthorizeUrl,
  generatePkcePair,
  isNativeOAuthProvider,
  sealOAuthState,
} from "@/server/providers/oauth-core";

export const Route = createFileRoute("/api/oauth/$provider/start")({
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

        if (!isNativeOAuthProvider(params.provider)) {
          return Response.json(
            {
              error: `Direct OAuth is not supported for "${params.provider}".`,
            },
            { status: 404 },
          );
        }

        const cfg = NATIVE_OAUTH_PROVIDERS[params.provider];
        const envRecord = env as unknown as Record<string, unknown>;
        const hasId =
          typeof envRecord[cfg.clientIdEnv] === "string" &&
          (envRecord[cfg.clientIdEnv] as string).trim().length > 0;
        const hasSecret =
          typeof envRecord[cfg.clientSecretEnv] === "string" &&
          (envRecord[cfg.clientSecretEnv] as string).trim().length > 0;

        if (!hasId || !hasSecret) {
          return Response.json(
            {
              error: "oauth_not_configured",
              provider: params.provider,
              message: `${cfg.label} OAuth credentials (${cfg.clientIdEnv}, ${cfg.clientSecretEnv}) are not configured. Run \`everyapp configure open-herald\` or set them in .dev.vars.`,
            },
            { status: 503 },
          );
        }

        const pkce = cfg.pkce ? await generatePkcePair() : undefined;
        const state = await sealOAuthState(
          {
            orgId: user.orgId,
            userId: user.id,
            provider: params.provider,
            codeVerifier: pkce?.codeVerifier,
          },
          envRecord,
        );

        const redirectUri = new URL(
          `/api/oauth/${params.provider}/callback`,
          request.url,
        ).toString();
        const authorizeUrl = buildAuthorizeUrl(params.provider, {
          redirectUri,
          state,
          codeChallenge: pkce?.codeChallenge,
          env: envRecord,
        });

        return Response.redirect(authorizeUrl, 302);
      },
    },
  },
});
