import { NextResponse } from "next/server";
import { llmConfigured, readLlmConfig } from "@/lib/agents/config";

export async function GET() {
  const config = readLlmConfig();
  return NextResponse.json({
    ok: true,
    product: "GridPulse",
    llmConfigured: llmConfigured(),
    model: config.model,
    weather: "open-meteo",
  });
}
