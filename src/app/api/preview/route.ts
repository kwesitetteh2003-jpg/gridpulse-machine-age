import { NextRequest, NextResponse } from "next/server";
import { runBaselinePreview } from "@/lib/agents/orchestrator";
import { injectedCloudScenario, injectedOutageScenario, combineScenarios, nominalScenario } from "@/lib/physics/scenario";
import { getSite } from "@/lib/sites";
import { fetchWeatherForSite } from "@/lib/weather/open-meteo";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const site = getSite(request.nextUrl.searchParams.get("site"));
    const weather = await fetchWeatherForSite(site, { fresh: request.nextUrl.searchParams.get("fresh") === "1" });
    const injectOutage = request.nextUrl.searchParams.get("outage") !== "0";
    const injectCloud = request.nextUrl.searchParams.get("cloud") === "1";
    const start = Number(request.nextUrl.searchParams.get("start") ?? 17);
    const duration = Number(request.nextUrl.searchParams.get("duration") ?? 6);
    let scenario = injectOutage ? injectedOutageScenario(start, duration, weather) : nominalScenario();
    if (injectCloud) {
      const cloud = injectedCloudScenario(13, 3, 0.25, weather);
      scenario = injectOutage ? combineScenarios(scenario, cloud) : cloud;
    }
    const preview = runBaselinePreview(site, weather, scenario);
    return NextResponse.json({
      liveWeather: true,
      simulatedFacility: true,
      site,
      weather,
      scenario,
      ...preview,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Preview failed." },
      { status: 502 },
    );
  }
}
