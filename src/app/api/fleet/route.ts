import { NextResponse } from "next/server";
import { compareControllers } from "@/lib/compare";
import { defaultDemoScenario } from "@/lib/physics/scenario";
import { refineAndSelectPlan } from "@/lib/physics/select";
import { simulate, summarizeWeather } from "@/lib/physics/simulate";
import { SITES } from "@/lib/sites";
import { findBreaches } from "@/lib/verifier/safety";
import { fetchWeatherForSites } from "@/lib/weather/open-meteo";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  try {
    const weatherBySite = await fetchWeatherForSites(SITES);
    const scenarioFor = (weather: (typeof weatherBySite)[string]) => defaultDemoScenario(weather);
    const sites = SITES.map((site) => {
      const weather = weatherBySite[site.id];
      const scenario = scenarioFor(weather);
      const selected = refineAndSelectPlan({ site, weather, scenario });
      const comparison = compareControllers(site, weather, scenario, selected.policy);
      const sim = simulate(site, weather, selected.policy, scenario);
      return {
        site,
        liveWeather: summarizeWeather(weather),
        fetchedAt: weather.fetchedAt,
        scenario: scenario.name,
        comparison,
        gridpulse: {
          dieselL: sim.totals.dieselL,
          maxColdC: sim.totals.maxColdC,
          minColdC: sim.totals.minColdC,
          verified: findBreaches(site, sim).length === 0,
          coldRoomC: sim.steps[0]?.coldRoomC,
        },
      };
    });
    return NextResponse.json({
      liveWeather: true,
      simulatedFacility: true,
      note: "Fleet scores use the deterministic GridPulse planner on live Open-Meteo weather so the view does not spend LLM quota.",
      sites,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Fleet refresh failed." },
      { status: 502 },
    );
  }
}
