import { readLlmConfig } from "@/lib/agents/config";
import { checkRateLimit, recordLlmCall } from "@/lib/agents/rate-limit";

export type LlmCallResult = {
  ok: boolean;
  model: string;
  content: string | null;
  error: string | null;
  usedFallbackModel: boolean;
  latencyMs: number;
};

type ChatResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
};

async function completeOnce(
  model: string,
  messages: Array<{ role: "system" | "user"; content: string }>,
  jsonSchema: { name: string; strict: boolean; schema: unknown },
): Promise<{ content: string | null; error: string | null; status: number }> {
  const config = readLlmConfig();
  if (!config.apiKey) {
    return { content: null, error: "No LLM API key configured.", status: 0 };
  }
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      // gpt-oss reasoning tokens count against the completion budget; 900 with default
      // reasoning effort truncated the JSON and Groq rejected it ("Failed to validate JSON").
      max_completion_tokens: 3000,
      ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
      messages,
      response_format: {
        type: "json_schema",
        json_schema: jsonSchema,
      },
    }),
  });
  const payload = (await response.json()) as ChatResponse;
  if (!response.ok) {
    return {
      content: null,
      error: payload.error?.message || `LLM HTTP ${response.status}`,
      status: response.status,
    };
  }
  const content = payload.choices?.[0]?.message?.content ?? null;
  if (!content) return { content: null, error: "LLM returned an empty completion.", status: response.status };
  return { content, error: null, status: response.status };
}

let dispatchCallCount = 0;
let dispatchCallCap = Number.POSITIVE_INFINITY;

export function beginDispatchCallBudget(cap = 2) {
  dispatchCallCount = 0;
  dispatchCallCap = cap;
}

export function dispatchCallsUsed(): number {
  return dispatchCallCount;
}

function budgetAvailable(): boolean {
  return dispatchCallCount < dispatchCallCap;
}

export async function callStructuredLlm(
  messages: Array<{ role: "system" | "user"; content: string }>,
  jsonSchema: { name: string; strict: boolean; schema: unknown },
): Promise<LlmCallResult> {
  const started = Date.now();
  const config = readLlmConfig();
  if (!budgetAvailable()) {
    return {
      ok: false,
      model: config.model,
      content: null,
      error: "Dispatch LLM budget exhausted (2 calls max).",
      usedFallbackModel: false,
      latencyMs: Date.now() - started,
    };
  }
  const limit = checkRateLimit();
  if (!limit.ok) {
    return {
      ok: false,
      model: config.model,
      content: null,
      error: `Local rate limit reached. Retry in ${limit.retryAfterSec}s.`,
      usedFallbackModel: false,
      latencyMs: Date.now() - started,
    };
  }

  recordLlmCall();
  dispatchCallCount += 1;
  try {
    const primary = await completeOnce(config.model, messages, jsonSchema);
    if (primary.content) {
      return {
        ok: true,
        model: config.model,
        content: primary.content,
        error: null,
        usedFallbackModel: false,
        latencyMs: Date.now() - started,
      };
    }
    const retryable = primary.status === 429 || primary.status >= 500 || primary.status === 400;
    if (retryable && config.fallbackModel !== config.model && budgetAvailable()) {
      const fallbackLimit = checkRateLimit();
      if (fallbackLimit.ok) {
        recordLlmCall();
        dispatchCallCount += 1;
        const secondary = await completeOnce(config.fallbackModel, messages, jsonSchema);
        if (secondary.content) {
          return {
            ok: true,
            model: config.fallbackModel,
            content: secondary.content,
            error: null,
            usedFallbackModel: true,
            latencyMs: Date.now() - started,
          };
        }
        return {
          ok: false,
          model: config.fallbackModel,
          content: null,
          error: secondary.error || primary.error,
          usedFallbackModel: true,
          latencyMs: Date.now() - started,
        };
      }
    }
    return {
      ok: false,
      model: config.model,
      content: null,
      error: primary.error,
      usedFallbackModel: false,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      model: config.model,
      content: null,
      error: error instanceof Error ? error.message : "LLM request failed.",
      usedFallbackModel: false,
      latencyMs: Date.now() - started,
    };
  }
}

export function parseJsonObject(content: string): unknown {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("LLM output was not valid JSON.");
  }
}
