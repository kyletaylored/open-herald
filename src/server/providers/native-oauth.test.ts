import { describe, expect, it, vi } from "vitest";
import { resolveProviderAdapter } from "./index";
import {
  buildAuthorizeUrl,
  exchangeOAuthCode,
  generatePkcePair,
  isTokenExpiringSoon,
  refreshOAuthToken,
  sealOAuthState,
  serializeTokenBundle,
  unsealOAuthState,
} from "./oauth-core";
import { ProviderReconnectError } from "./types";

const ENV = {
  OPEN_HERALD_CREDENTIAL_KEY: "test-oauth-key-open-herald-tier3",
  LINKEDIN_CLIENT_ID: "li-id",
  LINKEDIN_CLIENT_SECRET: "li-secret",
  YOUTUBE_CLIENT_ID: "yt-id",
  YOUTUBE_CLIENT_SECRET: "yt-secret",
  REDDIT_CLIENT_ID: "rd-id",
  REDDIT_CLIENT_SECRET: "rd-secret",
};

function mockR2(entries: Record<string, string>) {
  return {
    async get(key: string) {
      const content = entries[key];
      if (content === undefined) return null;
      const bytes = new TextEncoder().encode(content);
      return {
        async arrayBuffer() {
          return bytes.buffer;
        },
      };
    },
  } as unknown as R2Bucket;
}

describe("Tier 3 direct native OAuth core & live adapters", () => {
  it("generates PKCE pairs and seals/unseals OAuth state securely", async () => {
    const pkce = await generatePkcePair();
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge.length).toBeGreaterThanOrEqual(40);
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    const state = await sealOAuthState(
      {
        orgId: "org-1",
        userId: "user-1",
        provider: "youtube",
        codeVerifier: pkce.codeVerifier,
      },
      ENV,
    );
    const decoded = await unsealOAuthState(state, ENV);
    expect(decoded.orgId).toBe("org-1");
    expect(decoded.userId).toBe("user-1");
    expect(decoded.provider).toBe("youtube");
    expect(decoded.codeVerifier).toBe(pkce.codeVerifier);

    const authUrl = buildAuthorizeUrl("youtube", {
      redirectUri: "https://open-herald.example.com/api/oauth/youtube/callback",
      state,
      codeChallenge: pkce.codeChallenge,
      env: ENV,
    });
    expect(authUrl).toContain("code_challenge_method=S256");
    expect(authUrl).toContain("access_type=offline");

    // Expired state fails closed
    const expired = await sealOAuthState(
      { orgId: "org-1", userId: "user-1", provider: "youtube" },
      ENV,
      -1000,
    );
    await expect(unsealOAuthState(expired, ENV)).rejects.toThrow(/expired/i);

    // Wrong key fails closed
    await expect(
      unsealOAuthState(state, { OPEN_HERALD_CREDENTIAL_KEY: "other-key" }),
    ).rejects.toThrow();
  });

  it("exchanges auth codes, refreshes expiring tokens, and surfaces reconnect on 401", async () => {
    const exchangeFetch = vi.fn(async () =>
      Response.json({
        access_token: "acc-1",
        refresh_token: "ref-1",
        expires_in: 3600,
      }),
    );
    const bundle = await exchangeOAuthCode(
      "linkedin",
      {
        code: "auth-code",
        redirectUri: "https://app.example.com/api/oauth/linkedin/callback",
      },
      ENV,
      exchangeFetch as unknown as typeof fetch,
    );
    expect(bundle.accessToken).toBe("acc-1");
    expect(bundle.refreshToken).toBe("ref-1");
    expect(isTokenExpiringSoon(bundle)).toBe(false);

    const refreshFetch = vi.fn(async () =>
      Response.json({
        access_token: "acc-2",
        expires_in: 3600,
      }),
    );
    const refreshed = await refreshOAuthToken(
      "linkedin",
      { ...bundle, expiresAt: new Date(Date.now() - 1000).toISOString() },
      ENV,
      refreshFetch as unknown as typeof fetch,
    );
    expect(refreshed.accessToken).toBe("acc-2");
    expect(refreshed.refreshToken).toBe("ref-1");

    const failFetch = vi.fn(
      async () => new Response("invalid_grant", { status: 401 }),
    );
    await expect(
      refreshOAuthToken(
        "linkedin",
        bundle,
        ENV,
        failFetch as unknown as typeof fetch,
      ),
    ).rejects.toBeInstanceOf(ProviderReconnectError);
  });

  it("auto-refreshes expiring token during publish and calls onTokenRefreshed", async () => {
    let savedBundle: string | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("oauth/v2/accessToken")) {
        return Response.json({ access_token: "fresh-tok", expires_in: 3600 });
      }
      if (url.includes("api.linkedin.com/rest/posts")) {
        return new Response(JSON.stringify({ id: "li-post-1" }), {
          status: 201,
          headers: { "x-restli-id": "urn:li:share:999" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    const adapter = resolveProviderAdapter("linkedin", "native_oauth");
    const result = await adapter.publishPost(
      {
        id: "ch-li",
        orgId: "org-1",
        provider: "linkedin",
        name: "LinkedIn Co",
        handle: "openherald",
        authTier: "native_oauth",
        mode: "live",
        status: "active",
        simulateFailure: false,
        instanceUrl: null,
        gatewayProviderId: null,
        gatewayConnectionOwnerUserId: null,
        decryptedSecret: serializeTokenBundle({
          accessToken: "old-tok",
          refreshToken: "ref-tok",
          expiresAt: new Date(Date.now() - 10_000).toISOString(),
          accountId: "abc123",
        }),
      },
      {
        postId: "p-1",
        items: [{ position: 0, content: "Hello LinkedIn!", media: [] }],
      },
      {
        env: ENV,
        fetchImpl: fetchMock as unknown as typeof fetch,
        onTokenRefreshed: async (serialized) => {
          savedBundle = serialized;
        },
      },
    );

    expect(result.externalId).toBe("urn:li:share:999");
    expect(savedBundle).toContain("fresh-tok");
  });

  it("publishes across Threads, Instagram, Facebook, YouTube, TikTok, Pinterest, and Reddit", async () => {
    const baseChannel = (
      provider:
        | "threads"
        | "instagram"
        | "facebook"
        | "youtube"
        | "tiktok"
        | "pinterest"
        | "reddit",
    ) => ({
      id: `ch-${provider}`,
      orgId: "org-1",
      provider,
      name: provider,
      handle: "openherald",
      authTier: "native_oauth" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: null,
      gatewayProviderId: null,
      gatewayConnectionOwnerUserId: null,
      decryptedSecret: serializeTokenBundle({
        accessToken: "tok-ok",
        accountId: "acct-1",
      }),
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("threads_publish")) return Response.json({ id: "th-2" });
      if (url.includes("/threads")) return Response.json({ id: "th-1" });
      if (url.includes("media_publish")) return Response.json({ id: "ig-2" });
      if (url.includes("/media")) return Response.json({ id: "ig-1" });
      if (url.includes("/feed")) return Response.json({ id: "fb-1" });
      if (url.includes("youtube/v3/videos")) return Response.json({ id: "yt-1" });
      if (url.includes("tiktokapis.com"))
        return Response.json({ data: { publish_id: "tt-1" } });
      if (url.includes("pinterest.com")) return Response.json({ id: "pin-1" });
      if (url.includes("reddit.com"))
        return Response.json({
          json: {
            data: { id: "rd-1", url: "https://reddit.com/r/openherald/rd-1" },
          },
        });
      return new Response("Not found", { status: 404 });
    });

    const bucket = mockR2({ "org-1/v.mp4": "video-bytes" });
    const mediaItem = [
      {
        id: "m1",
        r2Key: "org-1/v.mp4",
        filename: "clip.mp4",
        mimeType: "video/mp4",
        sizeBytes: 11,
        altText: "Clip",
      },
    ];

    for (const [provider, expectedId, withMedia] of [
      ["threads", "th-2", false],
      ["instagram", "ig-2", true],
      ["facebook", "fb-1", false],
      ["youtube", "yt-1", true],
      ["tiktok", "tt-1", true],
      ["pinterest", "pin-1", true],
      ["reddit", "rd-1", false],
    ] as const) {
      const adapter = resolveProviderAdapter(provider, "native_oauth");
      const res = await adapter.publishPost(
        baseChannel(provider),
        {
          postId: `p-${provider}`,
          items: [
            {
              position: 0,
              content: `Hello ${provider}!`,
              media: withMedia ? mediaItem : [],
            },
          ],
        },
        {
          env: ENV,
          fetchImpl: fetchMock as unknown as typeof fetch,
          mediaBucket: bucket,
        },
      );
      expect(res.externalId).toBe(expectedId);
    }
  });
});
