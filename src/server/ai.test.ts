import { describe, expect, it, vi } from "vitest";
import { adaptCaptionForPlatform } from "./ai";

describe("Gateway AI caption adaptation", () => {
  it("adapts caption and enforces platform character limit", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        choices: [
          {
            message: {
              content: `  ${"A".repeat(320)}  `,
            },
          },
        ],
      }),
    );

    const res = await adaptCaptionForPlatform(
      {
        content: "Long announcement draft for every platform.",
        provider: "x",
        tone: "concise",
      },
      {
        env: {},
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.text.length).toBeLessThanOrEqual(280);
      expect(res.characterLimit).toBe(280);
    }
  });

  it("returns graceful notConfigured guidance when Gateway AI key is unset", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: "ai_provider_not_configured",
            message: "OpenRouter is not configured.",
            setup: "Run: everyapp provider add openrouter",
          }),
          {
            status: 503,
            headers: { "x-everyapp-error": "ai_provider_not_configured" },
          },
        ),
    );

    const res = await adaptCaptionForPlatform(
      {
        content: "Hello world",
        provider: "linkedin",
        tone: "professional",
      },
      {
        env: {},
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.notConfigured).toBe(true);
      expect(res.setup).toContain("openrouter");
    }
  });
});
