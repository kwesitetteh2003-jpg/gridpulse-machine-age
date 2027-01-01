import { simulate } from "@/lib/physics/simulate";
import type {
  Breach,
  DispatchPolicy,
  GuaranteeLevel,
  Scenario,
  ScenarioVerdict,
  SimResult,
  SiteSpec,
  VerificationReport,
  WeatherBundle,
} from "@/lib/physics/types";

export function findBreaches(site: SiteSpec, result: SimResult): Breach[] {
  const breaches: Breach[] = [];
  for (const step of result.steps) {
    if (step.coldRoomC > site.coldRoom.maxC) {
      breaches.push({
        kind: "cold-high",
        step: step.index,
        timeLabel: step.timeLabel,
        value: step.coldRoomC,
        limit: site.coldRoom.maxC,
        detail: `Cold room ${step.coldRoomC.toFixed(2)}°C exceeded ${site.coldRoom.maxC.toFixed(1)}°C`,
      });
    }
    if (step.coldRoomC < site.coldRoom.minC) {
      breaches.push({
        kind: "cold-low",
        step: step.index,
        timeLabel: step.timeLabel,
        value: step.coldRoomC,
        limit: site.coldRoom.minC,
        detail: `Cold room ${step.coldRoomC.toFixed(2)}°C fell below ${site.coldRoom.minC.toFixed(1)}°C`,
      });
    }
    if (step.unmetCriticalKw > 0.05) {
      breaches.push({
        kind: "critical-shed",
        step: step.index,
        timeLabel: step.timeLabel,
        value: step.unmetCriticalKw,
        limit: 0,
        detail: `Critical clinic load short by ${step.unmetCriticalKw.toFixed(2)} kW`,
      });
    }
    if (step.batterySoc + 1e-6 < result.policy.batteryEmergencyFloor) {
      breaches.push({
        kind: "battery-floor",
        step: step.index,
        timeLabel: step.timeLabel,
        value: step.batterySoc,
        limit: result.policy.batteryEmergencyFloor,
        detail: `Battery SoC ${(step.batterySoc * 100).toFixed(1)}% fell through the emergency floor`,
      });
    }
  }
  return breaches;
}

export function verifyScenario(site: SiteSpec, weather: WeatherBundle, policy: DispatchPolicy, scenario: Scenario): ScenarioVerdict {
  const result = simulate(site, weather, policy, scenario);
  const breaches = findBreaches(site, result);
  return {
    scenarioId: scenario.id,
    name: scenario.name,
    kind: scenario.kind,
    passed: breaches.length === 0,
    breaches: breaches.slice(0, 12),
    totals: result.totals,
  };
}

export function verifyPolicy(
  site: SiteSpec,
  weather: WeatherBundle,
  policy: DispatchPolicy,
  required: Scenario[],
  residual: Scenario[] = [],
): VerificationReport {
  const requiredVerdicts = required.map((scenario) => verifyScenario(site, weather, policy, scenario));
  const residualVerdicts = residual.map((scenario) => verifyScenario(site, weather, policy, scenario));
  const requiredPassed = requiredVerdicts.every((verdict) => verdict.passed);
  const residualFailed = residualVerdicts.filter((verdict) => !verdict.passed);
  const all = [...requiredVerdicts, ...residualVerdicts];

  let guarantee: GuaranteeLevel = "verified";
  if (!requiredPassed) guarantee = "failed";
  else if (residualFailed.length > 0) guarantee = "cannot-guarantee";

  const coldHighC = Math.min(...all.map((verdict) => site.coldRoom.maxC - verdict.totals.maxColdC));
  const coldLowC = Math.min(...all.map((verdict) => verdict.totals.minColdC - site.coldRoom.minC));
  const minSoc = Math.min(...all.map((verdict) => verdict.totals.minSoc));

  let summary: string;
  if (guarantee === "verified") {
    summary = `Verified on ${requiredVerdicts.length} required scenarios and ${residualVerdicts.length} residual stress cases. Cold-room margin ${coldHighC.toFixed(2)}°C below the 8°C ceiling.`;
  } else if (guarantee === "failed") {
    const first = requiredVerdicts.find((verdict) => !verdict.passed);
    const breach = first?.breaches[0];
    summary = `Rejected: ${first?.name ?? "required scenario"} failed${breach ? ` at ${breach.timeLabel} (${breach.detail})` : ""}.`;
  } else {
    summary = `The shipped plan held on every required scenario. The verifier then stress-tested residual cases the clinic cannot fully control, and ${residualFailed.length} of them still broke, including ${residualFailed[0]?.name}. That residual risk is reported on purpose: GridPulse will not claim a guarantee it cannot prove.`;
  }

  return {
    guarantee,
    verified: guarantee === "verified",
    requiredPassed,
    residualRisk: residualFailed.length > 0,
    scenarios: all,
    summary,
    margins: { coldHighC, coldLowC, minSoc },
  };
}
