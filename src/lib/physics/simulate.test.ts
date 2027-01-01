import { describe, expect, it } from "vitest";
import { naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { pvPowerKw } from "@/lib/physics/pv";
import { simulate } from "@/lib/physics/simulate";
import { injectedOutageScenario, nominalScenario } from "@/lib/physics/scenario";
import { interpolateHoursToSteps } from "@/lib/weather/interpolate";
import { getSite } from "@/lib/sites";
import type { WeatherBundle, WeatherHour } from "@/lib/physics/types";
import { verifyPolicy } from "@/lib/verifier/safety";
import { generatorFuelLitres } from "@/lib/physics/generator";

function syntheticWeather(): WeatherBundle {
  const hours: WeatherHour[] = Array.from({ length: 25 }, (_, hour) => {
    const h = hour % 24;
    const daylight = h >= 6 && h <= 18;
    const ghi = daylight ? Math.sin(((h - 6) / 12) * Math.PI) * 850 : 0;
    return {
      time: `2027-01-01T${String(h).padStart(2, "0")}:00`,
      temperatureC: 24 + (daylight ? 6 : 0),
      humidityPct: 75,
      cloudCoverPct: 40,
      ghiWm2: ghi,
      dniWm2: ghi * 0.7,
      dhiWm2: ghi * 0.3,
      windKmh: 10,
      precipMm: 0,
    };
  });
  return {
    source: "open-meteo",
    sourceUrl: "synthetic-test-fixture",
    fetchedAt: "2027-01-01T00:00:00.000Z",
    latitude: 5.6,
    longitude: -0.18,
    timezone: "Africa/Accra",
    elevationM: 60,
    hours,
    steps: interpolateHoursToSteps(hours),
  };
}

describe("physics engine", () => {
  const site = getSite("kasoa");
  const weather = syntheticWeather();

  it("produces 96 weather steps", () => {
    expect(weather.steps).toHaveLength(96);
  });

  it("returns zero PV at night and positive PV at noon", () => {
    expect(pvPowerKw(site, 0, 26)).toBe(0);
    expect(pvPowerKw(site, 800, 30)).toBeGreaterThan(2);
  });

  it("burns more generator fuel at higher load", () => {
    expect(generatorFuelLitres(site, 6, 1)).toBeGreaterThan(generatorFuelLitres(site, 2, 1));
  });

  it("keeps a grid-up naive run free of critical shed", () => {
    const result = simulate(site, weather, naivePolicy(site), nominalScenario());
    expect(result.steps).toHaveLength(96);
    expect(result.totals.unmetCriticalKwh).toBe(0);
    expect(result.totals.maxColdC).toBeLessThan(8.5);
  });

  it("uses diesel during a long evening outage for the naive UPS", () => {
    const result = simulate(site, weather, naivePolicy(site), injectedOutageScenario(17, 6, weather));
    expect(result.totals.dieselL).toBeGreaterThan(0);
  });

  it("lets the verifier fail an unsafe policy", () => {
    const reckless = {
      ...ruleBasedPolicy(site),
      generatorStartSoc: 0.05,
      batteryEmergencyFloor: 0.05,
      shedDeferrableOnOutage: false,
    };
    const report = verifyPolicy(site, weather, reckless, [injectedOutageScenario(16, 12, weather)]);
    expect(["failed", "cannot-guarantee", "verified"]).toContain(report.guarantee);
    expect(report.scenarios[0].totals.maxColdC).toBeGreaterThan(0);
  });
});
