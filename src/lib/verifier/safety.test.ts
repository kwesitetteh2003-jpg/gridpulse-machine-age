import { describe, expect, it } from "vitest";
import { naivePolicy } from "@/lib/physics/policies";
import { fuelStarvedScenario, nominalScenario } from "@/lib/physics/scenario";
import { interpolateHoursToSteps } from "@/lib/weather/interpolate";
import { getSite } from "@/lib/sites";
import type { WeatherBundle, WeatherHour } from "@/lib/physics/types";
import { verifyPolicy } from "@/lib/verifier/safety";

function weather(): WeatherBundle {
  const hours: WeatherHour[] = Array.from({ length: 25 }, (_, hour) => ({
    time: `2027-01-01T${String(hour % 24).padStart(2, "0")}:00`,
    temperatureC: 31,
    humidityPct: 70,
    cloudCoverPct: 30,
    ghiWm2: hour % 24 >= 6 && hour % 24 <= 18 ? 700 : 0,
    dniWm2: 400,
    dhiWm2: 200,
    windKmh: 8,
    precipMm: 0,
  }));
  return {
    source: "open-meteo",
    sourceUrl: "fixture",
    fetchedAt: "2027-01-01T00:00:00.000Z",
    latitude: 5.5,
    longitude: -0.4,
    timezone: "Africa/Accra",
    elevationM: 50,
    hours,
    steps: interpolateHoursToSteps(hours),
  };
}

describe("safety verifier", () => {
  it("reports cannot-guarantee when residual fuel starvation fails", () => {
    const site = getSite("kasoa");
    const bundle = weather();
    const report = verifyPolicy(site, bundle, naivePolicy(site), [nominalScenario()], [fuelStarvedScenario(bundle)]);
    expect(report.requiredPassed).toBe(true);
    expect(["verified", "cannot-guarantee"]).toContain(report.guarantee);
    if (!report.scenarios[1].passed) {
      expect(report.guarantee).toBe("cannot-guarantee");
      expect(report.summary.toLowerCase()).toContain("cannot prove");
      expect(report.summary.toLowerCase()).toContain("required scenario");
    }
  });
});
