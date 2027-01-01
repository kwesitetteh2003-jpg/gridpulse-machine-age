import { NextRequest, NextResponse } from "next/server";
import { runDispatch } from "@/lib/agents/orchestrator";
import { llmConfigured, readLlmConfig } from "@/lib/agents/config";
import { rateLimitSnapshot } from "@/lib/agents/rate-limit";
import { getSite } from "@/lib/sites";
import { fetchWeatherForSite } from "@/lib/weather/open-meteo";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      siteId?: string;
      injectOutage?: boolean;
      outageStartHour?: number;
      outageDurationHours?: number;
      injectCloud?: boolean;
      cloudStartHour?: number;
      cloudDurationHours?: number;
      forceFallback?: boolean;
    };
    const site = getSite(body.siteId);
    const weather = await fetchWeatherForSite(site);
    const result = await runDispatch({
      site,
      weather,
      injectOutage: body.injectOutage ?? true,
      outageStartHour: body.outageStartHour ?? 17,
      outageDurationHours: body.outageDurationHours ?? 6,
      injectCloud: body.injectCloud ?? false,
      cloudStartHour: body.cloudStartHour ?? 13,
      cloudDurationHours: body.cloudDurationHours ?? 3,
      forceFallback: body.forceFallback ?? false,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Dispatch failed." },
      { status: 500 },
    );
  }
}

export async function GET() {
  const config = readLlmConfig();
  return NextResponse.json({
    llmConfigured: llmConfigured(),
    baseUrl: config.baseUrl,
    model: config.model,
    fallbackModel: config.fallbackModel,
    rateLimit: rateLimitSnapshot(),
  });
}
