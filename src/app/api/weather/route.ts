import { NextRequest, NextResponse } from "next/server";
import { getSite, SITES } from "@/lib/sites";
import { fetchWeatherForSite, fetchWeatherForSites } from "@/lib/weather/open-meteo";
import { summarizeWeather } from "@/lib/physics/simulate";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const siteId = request.nextUrl.searchParams.get("site");
    const fleet = request.nextUrl.searchParams.get("fleet") === "1";
    if (fleet) {
      const bundles = await fetchWeatherForSites(SITES);
      return NextResponse.json({
        source: "open-meteo",
        live: true,
        sites: SITES.map((site) => ({
          site,
          weather: bundles[site.id],
          summary: summarizeWeather(bundles[site.id]),
        })),
      });
    }
    const site = getSite(siteId);
    const weather = await fetchWeatherForSite(site);
    return NextResponse.json({
      source: "open-meteo",
      live: true,
      site,
      weather,
      summary: summarizeWeather(weather),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Weather fetch failed." },
      { status: 502 },
    );
  }
}
