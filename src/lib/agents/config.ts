export type LlmConfig = {
  apiKey: string | null;
  baseUrl: string;
  model: string;
  fallbackModel: string;
};

export function readLlmConfig(): LlmConfig {
  const apiKey =
    process.env.LLM_API_KEY || process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || null;
  return {
    apiKey: apiKey && apiKey.trim() ? apiKey.trim() : null,
    baseUrl: (process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
    model: process.env.LLM_MODEL || "openai/gpt-oss-120b",
    fallbackModel: process.env.LLM_FALLBACK_MODEL || "openai/gpt-oss-20b",
  };
}

export function llmConfigured(): boolean {
  return Boolean(readLlmConfig().apiKey);
}
