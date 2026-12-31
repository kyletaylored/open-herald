import { describe, expect, it } from "vitest";
import {
  PROVIDER_SPECS,
  SOCIAL_PROVIDERS,
  validateProviderContent,
} from "@/shared/providers";
import { getProviderAdapter } from "./index";

describe("provider validation & mock adapter", () => {
  it("supports all 13 social platforms with accurate character limits", () => {
    expect(SOCIAL_PROVIDERS).toHaveLength(13);
    expect(PROVIDER_SPECS.x.characterLimit).toBe(280);
    expect(PROVIDER_SPECS.bluesky.characterLimit).toBe(300);
    expect(PROVIDER_SPECS.threads.characterLimit).toBe(500);
    expect(PROVIDER_SPECS.mastodon.characterLimit).toBe(500);
    expect(PROVIDER_SPECS.pinterest.characterLimit).toBe(500);
    expect(PROVIDER_SPECS.discord.characterLimit).toBe(2000);
    expect(PROVIDER_SPECS.instagram.characterLimit).toBe(2200);
    expect(PROVIDER_SPECS.tiktok.characterLimit).toBe(2200);
    expect(PROVIDER_SPECS.linkedin.characterLimit).toBe(3000);
    expect(PROVIDER_SPECS.slack.characterLimit).toBe(4000);
    expect(PROVIDER_SPECS.youtube.characterLimit).toBe(5000);
    expect(PROVIDER_SPECS.reddit.characterLimit).toBe(40000);
    expect(PROVIDER_SPECS.facebook.characterLimit).toBe(63206);

    const overX = validateProviderContent("x", [
      { content: "a".repeat(281), mediaIds: [] },
    ]);
    expect(overX.valid).toBe(false);
    expect(overX.errors[0]).toContain("280");

    const okLinkedin = validateProviderContent("linkedin", [
      { content: "a".repeat(281), mediaIds: [] },
    ]);
    expect(okLinkedin.valid).toBe(true);
  });

  it("enforces thread limits and media requirements for visual platforms", () => {
    const linkedinThread = validateProviderContent("linkedin", [
      { content: "First", mediaIds: [] },
      { content: "Second", mediaIds: [] },
    ]);
    expect(linkedinThread.valid).toBe(false);
    expect(linkedinThread.errors[0]).toContain("multi-item threads");

    const xThread = validateProviderContent("x", [
      { content: "First", mediaIds: [] },
      { content: "Second", mediaIds: [] },
    ]);
    expect(xThread.valid).toBe(true);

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

    const ytTooManyMedia = validateProviderContent("youtube", [
      { content: "Video", mediaIds: ["m1", "m2"] },
    ]);
    expect(ytTooManyMedia.valid).toBe(false);
    expect(ytTooManyMedia.errors[0]).toContain("1 media attachments");
  });

  it("enforces max media attachments per item", () => {
    const tooManyX = validateProviderContent("x", [
      { content: "Pics", mediaIds: ["1", "2", "3", "4", "5"] },
    ]);
    expect(tooManyX.valid).toBe(false);
    expect(tooManyX.errors[0]).toContain("4 media attachments");
  });

  it("publishes cleanly via mock adapter and supports simulated failures", async () => {
    const adapter = getProviderAdapter("x");
    const result = await adapter.publishPost(
      {
        id: "ch-1",
        provider: "x",
        name: "Main X",
        handle: "@openherald",
        mode: "mock",
        simulateFailure: false,
      },
      {
        postId: "post-1",
        items: [{ position: 0, content: "Hello world!", media: [] }],
      },
    );
    expect(result.externalId).toMatch(/^mock_x_/);
    expect(result.url).toContain("https://x.com/openherald/status/");

    const ytAdapter = getProviderAdapter("youtube");
    const ytResult = await ytAdapter.publishPost(
      {
        id: "ch-yt",
        provider: "youtube",
        name: "Main YT",
        handle: "openherald",
        mode: "mock",
        simulateFailure: false,
      },
      {
        postId: "post-yt",
        items: [
          {
            position: 0,
            content: "Launch walkthrough",
            media: [
              {
                id: "m1",
                filename: "demo.mp4",
                mimeType: "video/mp4",
                sizeBytes: 1024,
                altText: null,
              },
            ],
          },
        ],
      },
    );
    expect(ytResult.externalId).toMatch(/^mock_youtube_/);
    expect(ytResult.url).toContain("https://www.youtube.com/watch?v=");

    const fbAdapter = getProviderAdapter("facebook");
    const fbResult = await fbAdapter.publishPost(
      {
        id: "ch-fb",
        provider: "facebook",
        name: "Main FB",
        handle: "openherald",
        mode: "mock",
        simulateFailure: false,
      },
      {
        postId: "post-fb",
        items: [{ position: 0, content: "Hello Facebook!", media: [] }],
      },
    );
    expect(fbResult.externalId).toMatch(/^mock_facebook_/);
    expect(fbResult.url).toContain("https://www.facebook.com/openherald/posts/");

    await expect(
      adapter.publishPost(
        {
          id: "ch-1",
          provider: "x",
          name: "Main X",
          handle: "@openherald",
          mode: "mock",
          simulateFailure: true,
        },
        {
          postId: "post-1",
          items: [{ position: 0, content: "Hello world!", media: [] }],
        },
      ),
    ).rejects.toThrow("Simulated failure");

    await expect(
      adapter.publishPost(
        {
          id: "ch-1",
          provider: "x",
          name: "Main X",
          handle: "@openherald",
          mode: "mock",
          simulateFailure: false,
        },
        {
          postId: "post-1",
          items: [{ position: 0, content: "Trigger [FAIL_MOCK]", media: [] }],
        },
      ),
    ).rejects.toThrow("[FAIL_MOCK]");
  });
});
