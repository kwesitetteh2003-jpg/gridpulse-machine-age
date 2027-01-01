import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { benchmarkSite } from "@/lib/benchmark/run";
import { getSite } from "@/lib/sites";
import { fetchWeatherForSite } from "@/lib/weather/open-meteo";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const live = request.nextUrl.searchParams.get("live") === "1";
  if (!live) {
    try {
      const file = await readFile(path.join(process.cwd(), "benchmarks", "results.json"), "utf8");
      return NextResponse.json(JSON.parse(file));
    } catch {
      return NextResponse.json({ error: "No published benchmark file yet. Run npm run benchmark." }, { status: 404 });
    }
  }
  try {
    const site = getSite(request.nextUrl.searchParams.get("site"));
    const weather = await fetchWeatherForSite(site);
    const count = Math.min(40, Math.max(8, Number(request.nextUrl.searchParams.get("n") ?? 20)));
    const result = benchmarkSite(site, weather, count);
    return NextResponse.json({
      liveWeather: true,
      simulatedFacility: true,
      note: "Live Monte Carlo uses the deterministic GridPulse planner so interactive runs do not consume LLM quota.",
      result,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Live benchmark failed." },
      { status: 502 },
    );
  }
}
