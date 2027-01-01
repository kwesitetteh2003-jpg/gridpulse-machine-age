import { next24Hours, interpolateHoursToSteps } from "@/lib/weather/interpolate";
import type { SiteSpec, WeatherBundle, WeatherHour } from "@/lib/physics/types";

const OPEN_METEO = "https://api.open-meteo.com/v1/forecast";
const HOURLY = [
  "temperature_2m",
  "relative_humidity_2m",
  "cloud_cover",
  "shortwave_radiation",
  "direct_radiation",
  "diffuse_radiation",
  "direct_normal_irradiance",
  "wind_speed_10m",
  "precipitation",
].join(",");

type OpenMeteoHourly = {
  time: string[];
  temperature_2m: Array<number | null>;
  relative_humidity_2m: Array<number | null>;
  cloud_cover: Array<number | null>;
  shortwave_radiation: Array<number | null>;
  direct_normal_irradiance: Array<number | null>;
  diffuse_radiation: Array<number | null>;
  wind_speed_10m: Array<number | null>;
  precipitation: Array<number | null>;
};

type OpenMeteoResponse = {
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone: string;
  hourly: OpenMeteoHourly;
};

const cache = new Map<string, { expires: number; bundles: Record<string, WeatherBundle> }>();
const CACHE_MS = 10 * 60 * 1000;

function num(value: number | null | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function parseHours(hourly: OpenMeteoHourly): WeatherHour[] {
  return hourly.time.map((time, i) => ({
    time,
    temperatureC: num(hourly.temperature_2m[i], 25),
    humidityPct: num(hourly.relative_humidity_2m[i], 70),
    cloudCoverPct: num(hourly.cloud_cover[i], 40),
    ghiWm2: Math.max(0, num(hourly.shortwave_radiation[i])),
    dniWm2: Math.max(0, num(hourly.direct_normal_irradiance[i])),
    dhiWm2: Math.max(0, num(hourly.diffuse_radiation[i])),
    windKmh: num(hourly.wind_speed_10m[i]),
    precipMm: num(hourly.precipitation[i]),
  }));
}

export function buildForecastUrl(sites: SiteSpec[]): string {
  const params = new URLSearchParams({
    latitude: sites.map((site) => site.latitude.toFixed(4)).join(","),
    longitude: sites.map((site) => site.longitude.toFixed(4)).join(","),
    hourly: HOURLY,
    timezone: "auto",
    forecast_days: "3",
  });
  return `${OPEN_METEO}?${params.toString()}`;
}

function toBundle(site: SiteSpec, payload: OpenMeteoResponse, sourceUrl: string): WeatherBundle {
  const hours = next24Hours(parseHours(payload.hourly), new Date(), payload.timezone || site.timezone);
  if (hours.length < 24) {
    throw new Error(`Open-Meteo returned only ${hours.length} hours for ${site.id}.`);
  }
  return {
    source: "open-meteo",
    sourceUrl,
    fetchedAt: new Date().toISOString(),
    latitude: payload.latitude,
    longitude: payload.longitude,
    timezone: payload.timezone || site.timezone,
    elevationM: typeof payload.elevation === "number" ? payload.elevation : null,
    hours: hours.slice(0, 25),
    steps: interpolateHoursToSteps(hours.slice(0, 25)),
  };
}

export async function fetchWeatherForSites(
  sites: SiteSpec[],
  options?: { fresh?: boolean },
): Promise<Record<string, WeatherBundle>> {
  const key = sites.map((site) => site.id).join(",");
  const hit = cache.get(key);
  if (!options?.fresh && hit && hit.expires > Date.now()) {
    return hit.bundles;
  }

  const sourceUrl = buildForecastUrl(sites);
  const response = await fetch(sourceUrl, {
    headers: { Accept: "application/json" },
    next: { revalidate: 600 },
  });
  if (!response.ok) {
    throw new Error(`Open-Meteo request failed (${response.status}).`);
  }
  const json = (await response.json()) as OpenMeteoResponse | OpenMeteoResponse[];
  const payloads = Array.isArray(json) ? json : [json];
  if (payloads.length !== sites.length) {
    throw new Error("Open-Meteo returned a different number of locations than requested.");
  }

  const result: Record<string, WeatherBundle> = {};
  sites.forEach((site, index) => {
    result[site.id] = toBundle(site, payloads[index], sourceUrl);
  });

  cache.set(key, { expires: Date.now() + CACHE_MS, bundles: result });
  return result;
}

export async function fetchWeatherForSite(site: SiteSpec, options?: { fresh?: boolean }): Promise<WeatherBundle> {
  const all = await fetchWeatherForSites([site], options);
  return all[site.id];
}

export function weatherFingerprint(bundle: WeatherBundle): string {
  const ghi = bundle.steps.filter((_, i) => i % 4 === 0).map((step) => Math.round(step.ghiWm2));
  const temps = bundle.steps.filter((_, i) => i % 4 === 0).map((step) => step.temperatureC.toFixed(1));
  return `${bundle.latitude.toFixed(3)}:${bundle.longitude.toFixed(3)}:${ghi.join(",")}:${temps.join(",")}`;
}
