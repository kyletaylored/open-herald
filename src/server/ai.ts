import {
  aiBaseUrl,
  createGatewayFetch,
  gatewayRefusal,
  refusalFromError,
} from "@every-app/sdk/server";
import { z } from "zod";
import {
  PROVIDER_SPECS,
  SOCIAL_PROVIDERS,
  type SocialProviderId,
} from "@/shared/providers";

export const adaptCaptionInput = z
  .object({
    content: z.string().trim().min(1, "Write a base post first.").max(10000),
    provider: z.enum(SOCIAL_PROVIDERS),
    tone: z
      .enum(["concise", "professional", "casual", "engaging"])
      .default("engaging"),
  })
  .strict();

export type AdaptCaptionResult =
  | {
      ok: true;
      text: string;
      provider: SocialProviderId;
      characterLimit: number;
    }
  | {
      ok: false;
      notConfigured: boolean;
      error: string;
      setup?: string | null;
      command?: string | null;
    };

const AI_MODEL = "openai/gpt-4o-mini";

/**
 * Adapts a base post for a target social platform via the EveryApp Gateway AI proxy.
 * Never holds or reads provider AI keys inside OpenHerald.
 */
export async function adaptCaptionForPlatform(
  input: z.infer<typeof adaptCaptionInput>,
  runtime: {
    env: Record<string, unknown>;
    fetchImpl?: typeof fetch;
  },
): Promise<AdaptCaptionResult> {
  const spec = PROVIDER_SPECS[input.provider];
  const fetchImpl =
    runtime.fetchImpl ?? createGatewayFetch({ env: runtime.env });

  try {
    const res = await fetchImpl(`${aiBaseUrl("openrouter")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: AI_MODEL,
        temperature: 0.5,
        messages: [
          {
            role: "system",
            content: `You rewrite social media posts for ${spec.label}. Keep the core message, use a ${input.tone} tone, stay strictly under ${spec.characterLimit} characters, and return only the rewritten post text with no quotes or preamble.`,
          },
          {
            role: "user",
            content: input.content,
          },
        ],
      }),
    });

    if (!res.ok) {
      const refusal = await gatewayRefusal(res.clone());
      if (
        refusal?.code === "ai_provider_not_configured" ||
        refusal?.code === "ai_default_not_configured" ||
        refusal?.code === "provider_not_allowed"
      ) {
        return {
          ok: false,
          notConfigured: true,
          error:
            refusal.message ??
            "AI caption adaptation is not configured on this Gateway.",
          setup: refusal.setup ?? "Run: everyapp provider add openrouter",
          command: refusal.command ?? null,
        };
      }
      return {
        ok: false,
        notConfigured: false,
        error:
          refusal?.message ??
          `AI request failed (${res.status}). Check your Gateway AI provider configuration.`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawText = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!rawText) {
      return {
        ok: false,
        notConfigured: false,
        error: "AI model returned an empty caption.",
      };
    }

    const text =
      rawText.length > spec.characterLimit
        ? `${rawText.slice(0, spec.characterLimit - 1).trimEnd()}…`
        : rawText;

    return {
      ok: true,
      text,
      provider: input.provider,
      characterLimit: spec.characterLimit,
    };
  } catch (err) {
    const refusal = refusalFromError(err);
    if (
      refusal?.code === "ai_provider_not_configured" ||
      refusal?.code === "ai_default_not_configured" ||
      refusal?.code === "provider_not_allowed"
    ) {
      return {
        ok: false,
        notConfigured: true,
        error:
          refusal.message ??
          "AI caption adaptation is not configured on this Gateway.",
        setup: refusal.setup ?? "Run: everyapp provider add openrouter",
        command: refusal.command ?? null,
      };
    }
    return {
      ok: false,
      notConfigured: false,
      error:
        err instanceof Error
          ? err.message
          : "AI caption adaptation request failed.",
    };
  }
}
