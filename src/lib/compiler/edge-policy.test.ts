import { describe, expect, it } from "vitest";
import { compileEdgePolicy } from "@/lib/compiler/edge-policy";
import { naivePolicy } from "@/lib/physics/policies";
import { getSite } from "@/lib/sites";
import type { VerificationReport, WeatherBundle } from "@/lib/physics/types";

describe("edge policy compiler", () => {
  it("exports offline rules and a shift brief", () => {
    const site = getSite("kasoa");
    const weather = {
      fetchedAt: "2027-01-01T05:00:00.000Z",
    } as WeatherBundle;
    const verification = {
      guarantee: "cannot-guarantee",
      summary: "Required scenarios passed, residual overnight risk remains.",
    } as VerificationReport;
    const bundle = compileEdgePolicy(site, weather, naivePolicy(site), verification);
    expect(bundle.rules.length).toBeGreaterThan(3);
    expect(bundle.shiftBrief).toContain("GRIDPULSE SHIFT BRIEF");
    expect(bundle.shiftBrief).toContain("required plan held; residual risk disclosed");
    expect(bundle.mqtt.topic).toContain("kasoa");
    expect(bundle.homeAssistant).toContain("GridPulse");
  });
});
