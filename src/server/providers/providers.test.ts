import { describe, expect, it, vi } from "vitest";
import {
  PROVIDER_SPECS,
  SOCIAL_PROVIDERS,
  validateProviderContent,
} from "@/shared/providers";
import {
  GATEWAY_OAUTH_PROVIDERS,
  ProviderReconnectError,
  getProviderAdapter,
  resolveProviderAdapter,
} from "./index";
import { assertValidDiscordWebhookUrl } from "./discord";
import {
  assertSafePublicHttpsUrl,
  decryptChannelSecret,
  encryptChannelSecret,
} from "./security";

function createMockR2Bucket(entries: Record<string, string>) {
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

describe("provider validation, security & 3-tier adapters", () => {
  it("supports all 13 social platforms with accurate capabilities", () => {
    expect(SOCIAL_PROVIDERS).toHaveLength(13);
    for (const provider of SOCIAL_PROVIDERS) {
      const adapter = getProviderAdapter(provider);
      const caps = adapter.getCapabilities();
      expect(caps.characterLimit).toBe(PROVIDER_SPECS[provider].characterLimit);
      expect(caps.maxMediaCount).toBe(PROVIDER_SPECS[provider].maxMediaPerItem);
      expect(caps.maxThreadLength).toBe(PROVIDER_SPECS[provider].maxThreadLength);
      expect(caps.requiresMedia).toBe(PROVIDER_SPECS[provider].requiresMedia);
      expect(caps.supportedMimeTypes.length).toBeGreaterThan(0);
    }

    const overX = validateProviderContent("x", [
      { content: "a".repeat(281), mediaIds: [] },
    ]);
    expect(overX.valid).toBe(false);
    expect(overX.errors[0]).toContain("280");
  });

  it("enforces thread limits and media requirements for visual platforms", () => {
    const linkedinThread = validateProviderContent("linkedin", [
      { content: "First", mediaIds: [] },
      { content: "Second", mediaIds: [] },
    ]);
    expect(linkedinThread.valid).toBe(false);

    for (const provider of [
      "instagram",
      "tiktok",
      "youtube",
      "pinterest",
    ] as const) {
      const noMedia = validateProviderContent(provider, [
        { content: "Caption text", mediaIds: [] },
      ]);
      expect(noMedia.valid).toBe(false);
      expect(noMedia.errors[0]).toContain("image or video attachment");

      const withMedia = validateProviderContent(provider, [
        { content: "Caption text", mediaIds: ["media-1"] },
      ]);
      expect(withMedia.valid).toBe(true);
    }
  });

  it("blocks SSRF targets and allows public HTTPS instance URLs", () => {
    expect(assertSafePublicHttpsUrl("https://mastodon.social/")).toBe(
      "https://mastodon.social",
    );
    expect(assertSafePublicHttpsUrl("https://bsky.social")).toBe(
      "https://bsky.social",
    );

    const blocked = [
      "http://mastodon.social",
      "https://localhost:8080",
      "https://app.localhost",
      "https://127.0.0.1",
      "https://10.0.0.5",
      "https://172.16.1.2",
      "https://192.168.1.10",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/",
      "https://user:pass@mastodon.social",
      "not-a-url",
    ];
    for (const url of blocked) {
      expect(() => assertSafePublicHttpsUrl(url)).toThrow();
    }
  });

  it("encrypts and decrypts Tier 1 credentials with AES-256-GCM", async () => {
    const env = { OPEN_HERALD_CREDENTIAL_KEY: "test-32-byte-secret-key-value-ok" };
    const encrypted = await encryptChannelSecret("app-password-xyz", env);
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain("app-password-xyz");

    const decrypted = await decryptChannelSecret(encrypted, env);
    expect(decrypted).toBe("app-password-xyz");

    // Wrong key fails closed
    await expect(
      decryptChannelSecret(encrypted, {
        OPEN_HERALD_CREDENTIAL_KEY: "different-key",
      }),
    ).rejects.toThrow();

    // Production env without key fails closed
    await expect(
      encryptChannelSecret("secret", {}),
    ).rejects.toThrow(/OPEN_HERALD_CREDENTIAL_KEY/);
  });

  it("Tier 0 mock adapter publishes and supports simulated failures", async () => {
    const adapter = resolveProviderAdapter("x", "mock");
    const result = await adapter.publishPost(
      {
        id: "ch-1",
        orgId: "org-1",
        provider: "x",
        name: "Main X",
        handle: "@openherald",
        authTier: "mock",
        mode: "mock",
        status: "active",
        simulateFailure: false,
        instanceUrl: null,
        gatewayProviderId: null,
        gatewayConnectionOwnerUserId: null,
      },
      {
        postId: "post-1",
        items: [{ position: 0, content: "Hello world!", media: [] }],
      },
    );
    expect(result.externalId).toMatch(/^mock_x_/);
    expect(result.url).toContain("https://x.com/openherald/status/");
  });

  it("Tier 1 Bluesky adapter authenticates, uploads R2 blobs, and chains threads", async () => {
    let recordCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
        return Response.json({
          accessJwt: "jwt-123",
          did: "did:plc:abc123",
          handle: "openherald.bsky.social",
        });
      }
      if (url.endsWith("/xrpc/com.atproto.repo.uploadBlob")) {
        return Response.json({
          blob: {
            $type: "blob",
            ref: { $link: "bafk123" },
            mimeType: "image/png",
            size: 4,
          },
        });
      }
      if (url.endsWith("/xrpc/com.atproto.repo.createRecord")) {
        recordCount += 1;
        return Response.json({
          uri: `at://did:plc:abc123/app.bsky.feed.post/rkey${recordCount}`,
          cid: `cid${recordCount}`,
        });
      }
      return new Response("Not found", { status: 404 });
    });

    const adapter = resolveProviderAdapter("bluesky", "token");
    const bucket = createMockR2Bucket({ "org-1/img1.png": "png!" });
    const channel = {
      id: "ch-bsky",
      orgId: "org-1",
      provider: "bluesky" as const,
      name: "Bluesky",
      handle: "@openherald.bsky.social",
      authTier: "token" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: "https://bsky.social",
      gatewayProviderId: null,
      gatewayConnectionOwnerUserId: null,
      decryptedSecret: "xxxx-xxxx-xxxx-xxxx",
    };

    const health = await adapter.checkConnectionHealth(channel, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(health.ok).toBe(true);
    expect(health.accountLabel).toBe("@openherald.bsky.social");

    const published = await adapter.publishPost(
      channel,
      {
        postId: "p-1",
        items: [
          {
            position: 0,
            content: "First post in thread",
            media: [
              {
                id: "img1",
                r2Key: "org-1/img1.png",
                filename: "hero.png",
                mimeType: "image/png",
                sizeBytes: 4,
                altText: "Hero banner",
              },
            ],
          },
          { position: 1, content: "Second reply", media: [] },
        ],
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        mediaBucket: bucket,
      },
    );
    expect(published.externalId).toBe(
      "at://did:plc:abc123/app.bsky.feed.post/rkey1",
    );
    expect(published.url).toBe(
      "https://bsky.app/profile/openherald.bsky.social/post/rkey1",
    );
  });

  it("Tier 1 Mastodon adapter verifies credentials, uploads media, and posts", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/accounts/verify_credentials")) {
        return Response.json({ acct: "openherald" });
      }
      if (url.endsWith("/api/v2/media")) {
        return Response.json({ id: "media-99" });
      }
      if (url.endsWith("/api/v1/statuses")) {
        return Response.json({
          id: "status-42",
          url: "https://mastodon.social/@openherald/status-42",
        });
      }
      return new Response("Not found", { status: 404 });
    });

    const adapter = resolveProviderAdapter("mastodon", "token");
    const channel = {
      id: "ch-masto",
      orgId: "org-1",
      provider: "mastodon" as const,
      name: "Mastodon",
      handle: "@openherald",
      authTier: "token" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: "https://mastodon.social",
      gatewayProviderId: null,
      gatewayConnectionOwnerUserId: null,
      decryptedSecret: "masto-token",
    };

    const health = await adapter.checkConnectionHealth(channel, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(health.ok).toBe(true);
    expect(health.accountLabel).toBe("@openherald");

    const published = await adapter.publishPost(
      channel,
      {
        postId: "p-masto",
        items: [
          {
            position: 0,
            content: "Hello Mastodon!",
            media: [
              {
                id: "m1",
                r2Key: "org-1/m1.png",
                filename: "pic.png",
                mimeType: "image/png",
                sizeBytes: 3,
                altText: "Alt",
              },
            ],
          },
        ],
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        mediaBucket: createMockR2Bucket({ "org-1/m1.png": "abc" }),
      },
    );
    expect(published.externalId).toBe("status-42");
    expect(published.url).toBe("https://mastodon.social/@openherald/status-42");
  });

  it("Tier 1 Discord webhook adapter validates URLs, checks health, posts JSON and R2 media", async () => {
    expect(
      assertValidDiscordWebhookUrl(
        "https://discord.com/api/webhooks/123456789/abc_DEF-123",
      ),
    ).toBe("https://discord.com/api/webhooks/123456789/abc_DEF-123");

    const invalid = [
      "https://evil.example.com/api/webhooks/123456789/abc",
      "http://discord.com/api/webhooks/123456789/abc",
      "https://discord.com/api/not-a-webhook",
      "https://127.0.0.1/api/webhooks/123456789/abc",
    ];
    for (const url of invalid) {
      expect(() => assertValidDiscordWebhookUrl(url)).toThrow();
    }

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "GET") {
        return Response.json({ id: "123456789", name: "Announcements Bot" });
      }
      if (url.includes("?wait=true")) {
        return Response.json({ id: "msg-555", channel_id: "chan-777" });
      }
      return new Response("Not found", { status: 404 });
    });

    const adapter = resolveProviderAdapter("discord", "token");
    const channel = {
      id: "ch-discord",
      orgId: "org-1",
      provider: "discord" as const,
      name: "Discord",
      handle: "#announcements",
      authTier: "token" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: null,
      gatewayProviderId: null,
      gatewayConnectionOwnerUserId: null,
      decryptedSecret: "https://discord.com/api/webhooks/123456789/abc_DEF-123",
    };

    const health = await adapter.checkConnectionHealth(channel, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(health.ok).toBe(true);
    expect(health.accountLabel).toBe("Announcements Bot");

    const textRes = await adapter.publishPost(
      channel,
      {
        postId: "p-d1",
        items: [{ position: 0, content: "Hello Discord!", media: [] }],
      },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(textRes.externalId).toBe("msg-555");
    expect(textRes.url).toBe(
      "https://discord.com/channels/@me/chan-777/msg-555",
    );

    const mediaRes = await adapter.publishPost(
      channel,
      {
        postId: "p-d2",
        items: [
          {
            position: 0,
            content: "With image",
            media: [
              {
                id: "m1",
                r2Key: "org-1/m1.png",
                filename: "banner.png",
                mimeType: "image/png",
                sizeBytes: 3,
                altText: "Banner",
              },
            ],
          },
        ],
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        mediaBucket: createMockR2Bucket({ "org-1/m1.png": "png" }),
      },
    );
    expect(mediaRes.externalId).toBe("msg-555");
  });

  it("Tier 2 Gateway OAuth adapter publishes and flags 409 reconnect", async () => {
    const xAdapter = resolveProviderAdapter("x", "gateway_oauth");
    const okFetch = vi.fn(async () =>
      Response.json({ data: { id: "tweet-777" } }),
    );
    const channel = {
      id: "ch-x-gw",
      orgId: "org-1",
      provider: "x" as const,
      name: "X via Gateway",
      handle: "@openherald",
      authTier: "gateway_oauth" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: null,
      gatewayProviderId: GATEWAY_OAUTH_PROVIDERS.x,
      gatewayConnectionOwnerUserId: "user-1",
    };

    const res = await xAdapter.publishPost(
      channel,
      {
        postId: "p-x",
        items: [{ position: 0, content: "Posted via Gateway!", media: [] }],
      },
      { fetchImpl: okFetch as unknown as typeof fetch },
    );
    expect(res.externalId).toBe("tweet-777");
    expect(res.url).toBe("https://x.com/openherald/status/tweet-777");

    const reconnectFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: "integration_not_connected",
            message: "Reconnect required",
          }),
          {
            status: 409,
            headers: { "x-everyapp-error": "integration_not_connected" },
          },
        ),
    );
    await expect(
      xAdapter.publishPost(
        channel,
        {
          postId: "p-x2",
          items: [{ position: 0, content: "Will fail", media: [] }],
        },
        { fetchImpl: reconnectFetch as unknown as typeof fetch },
      ),
    ).rejects.toBeInstanceOf(ProviderReconnectError);
  });

  it("Tier 3 native OAuth adapter requires valid token bundle", async () => {
    const adapter = resolveProviderAdapter("linkedin", "native_oauth");
    const channel = {
      id: "ch-li",
      orgId: "org-1",
      provider: "linkedin" as const,
      name: "LinkedIn",
      handle: "@openherald",
      authTier: "native_oauth" as const,
      mode: "live" as const,
      status: "active" as const,
      simulateFailure: false,
      instanceUrl: null,
      gatewayProviderId: null,
      gatewayConnectionOwnerUserId: null,
    };
    const health = await adapter.checkConnectionHealth(channel);
    expect(health.ok).toBe(false);
    expect(health.state).toBe("needs_reconnect");
    await expect(
      adapter.publishPost(channel, {
        postId: "p-li",
        items: [{ position: 0, content: "Hello", media: [] }],
      }),
    ).rejects.toBeInstanceOf(ProviderReconnectError);
  });
});
