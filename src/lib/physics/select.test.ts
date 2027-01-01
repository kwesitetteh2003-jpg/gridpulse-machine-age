import { describe, expect, it } from "vitest";
import { naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { injectedOutageScenario } from "@/lib/physics/scenario";
import { refineAndSelectPlan, resetPreviousBestForTests } from "@/lib/physics/select";
import { simulate } from "@/lib/physics/simulate";
import { interpolateHoursToSteps } from "@/lib/weather/interpolate";
import { getSite } from "@/lib/sites";
import type { DispatchPolicy, WeatherBundle, WeatherHour } from "@/lib/physics/types";
import { findBreaches } from "@/lib/verifier/safety";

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

function wastefulLlmPolicy(siteIdPolicy: DispatchPolicy): DispatchPolicy {
  return {
    ...siteIdPolicy,
    id: "gridpulse-llm",
    name: "GridPulse LLM dispatch",
    source: "llm",
    batteryReserveSoc: 0.95,
    generatorStartSoc: 0.92,
    generatorStopSoc: 0.99,
    precoolEnabled: false,
    shedDeferrableOnOutage: false,
    chargeBatteryFromGenerator: false,
    generatorOnOutage: true,
    rationale: "Deliberately diesel-heavy LLM-style policy used as a test fixture.",
  };
}

describe("physics selector", () => {
  it("never ships a worse plan than the rule-based baseline when a wasteful LLM policy is proposed", () => {
    resetPreviousBestForTests();
    const site = getSite("kasoa");
    const weather = syntheticWeather();
    const scenario = injectedOutageScenario(17, 6, weather);
    const rule = simulate(site, weather, ruleBasedPolicy(site), scenario);
    const raw = simulate(site, weather, wastefulLlmPolicy(naivePolicy(site)), scenario);

    expect(raw.totals.dieselL).toBeGreaterThan(rule.totals.dieselL);
    expect(findBreaches(site, rule)).toHaveLength(0);

    const selected = refineAndSelectPlan({
      site,
      weather,
      scenario,
      llmPolicy: wastefulLlmPolicy(naivePolicy(site)),
    });
    const shipped = simulate(site, weather, selected.policy, scenario);

    expect(selected.llmDieselL).toBeGreaterThan(selected.ruleDieselL);
    expect(selected.refined).toBe(true);
    expect(shipped.totals.dieselL).toBeLessThanOrEqual(rule.totals.dieselL + 1e-9);
    expect(findBreaches(site, shipped)).toHaveLength(0);
    expect(selected.summary).toContain("Raw LLM proposal");
    expect(selected.summary).toContain("Rule-based baseline");
  });
});
