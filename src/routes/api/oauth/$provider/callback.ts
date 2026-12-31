import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { db } from "@/db";
import { channels } from "@/db/schema";
import {
  NATIVE_OAUTH_PROVIDERS,
  exchangeOAuthCode,
  isNativeOAuthProvider,
  serializeTokenBundle,
  unsealOAuthState,
} from "@/server/providers/oauth-core";
import { encryptChannelSecret } from "@/server/providers/security";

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

        if (!isNativeOAuthProvider(params.provider)) {
          return Response.json(
            { error: `Unknown OAuth provider "${params.provider}".` },
            { status: 404 },
          );
        }

        const url = new URL(request.url);
        const oauthError = url.searchParams.get("error");
        if (oauthError) {
          return Response.json(
            {
              error: "oauth_denied",
              provider: params.provider,
              message: `Authorization denied: ${oauthError.slice(0, 120)}`,
            },
            { status: 400 },
          );
        }

        const code = url.searchParams.get("code");
        const stateParam = url.searchParams.get("state");
        if (!code || !stateParam) {
          return Response.json(
            { error: "Missing authorization code or state parameter." },
            { status: 400 },
          );
        }

        const envRecord = env as unknown as Record<string, unknown>;
        let state;
        try {
          state = await unsealOAuthState(stateParam, envRecord);
        } catch (err) {
          return Response.json(
            {
              error: "invalid_state",
              message:
                err instanceof Error ? err.message : "Invalid OAuth state.",
            },
            { status: 400 },
          );
        }

        if (
          state.provider !== params.provider ||
          state.orgId !== user.orgId ||
          state.userId !== user.id
        ) {
          return Response.json(
            { error: "OAuth state mismatch." },
            { status: 403 },
          );
        }

        const redirectUri = new URL(
          `/api/oauth/${params.provider}/callback`,
          request.url,
        ).toString();

        try {
          const bundle = await exchangeOAuthCode(
            params.provider,
            {
              code,
              redirectUri,
              codeVerifier: state.codeVerifier,
            },
            envRecord,
          );
          const encrypted = await encryptChannelSecret(
            serializeTokenBundle(bundle),
            envRecord,
          );
          const now = new Date().toISOString();
          const cfg = NATIVE_OAUTH_PROVIDERS[params.provider];

          await db.insert(channels).values({
            id: crypto.randomUUID(),
            orgId: user.orgId,
            createdByUserId: user.id,
            provider: params.provider,
            name: `${cfg.label} Account`,
            handle: bundle.handle ?? `@${params.provider}`,
            authTier: "native_oauth",
            connectionState: "connected",
            mode: "live",
            status: "active",
            simulateFailure: false,
            credentialsEncrypted: encrypted,
            lastHealthCheckAt: now,
            createdAt: now,
            updatedAt: now,
          });

          const dest = new URL("/channels", request.url);
          dest.searchParams.set("connected", params.provider);
          return Response.redirect(dest.toString(), 302);
        } catch (err) {
          return Response.json(
            {
              error: "oauth_exchange_failed",
              message:
                err instanceof Error
                  ? err.message
                  : "Failed to complete OAuth token exchange.",
            },
            { status: 502 },
          );
        }
      },
    },
  },
});
