import { clampPolicy } from "@/lib/physics/policies";
import { simulate } from "@/lib/physics/simulate";
import { severeOvernightScenario } from "@/lib/physics/scenario";
import type { DispatchPolicy, Scenario, SiteSpec, WeatherBundle } from "@/lib/physics/types";
import { findBreaches } from "@/lib/verifier/safety";

export type OptimizerResult = {
  policy: DispatchPolicy;
  evaluated: number;
  feasible: boolean;
  score: number;
};

function scorePlan(site: SiteSpec, weather: WeatherBundle, policy: DispatchPolicy, scenarios: Scenario[]): { score: number; feasible: boolean } {
  let diesel = 0;
  let breaches = 0;
  let tightness = 0;
  for (const scenario of scenarios) {
    const result = simulate(site, weather, policy, scenario);
    diesel += result.totals.dieselL;
    const found = findBreaches(site, result);
    breaches += found.length;
    tightness += Math.max(0, result.totals.maxColdC - 7.2) + Math.max(0, 2.6 - result.totals.minColdC);
  }
  const feasible = breaches === 0;
  const score = (feasible ? 0 : 1_000_000) + breaches * 10_000 + diesel * 100 + tightness * 50;
  return { score, feasible };
}

export function optimizePolicy(
  site: SiteSpec,
  weather: WeatherBundle,
  scenarios: Scenario[],
  seedPolicy?: DispatchPolicy,
): OptimizerResult {
  const reserves = [0.55, 0.68, 0.78, 0.88, 0.95];
  const genStarts = [0.22, 0.32, 0.42, 0.7];
  const precool = [false, true];
  const chargeGen = [false, true];
  const genOnOutage = [false, true];
  const deferrableStarts = [Math.max(8, site.loads.defaultDeferrableStartHour - 1), 11];

  let best: DispatchPolicy | null = seedPolicy ? clampPolicy(site, seedPolicy) : null;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestFeasible = false;
  let evaluated = 0;

  const evalScenarios = [...scenarios];
  if (!evalScenarios.some((scenario) => scenario.kind === "severe")) {
    evalScenarios.push(severeOvernightScenario(weather));
  }

  if (best) {
    const seeded = scorePlan(site, weather, best, evalScenarios);
    bestScore = seeded.score;
    bestFeasible = seeded.feasible;
    evaluated += 1;
  }

  for (const batteryReserveSoc of reserves) {
    for (const generatorStartSoc of genStarts) {
      for (const precoolEnabled of precool) {
        for (const chargeBatteryFromGenerator of chargeGen) {
          for (const generatorOnOutage of genOnOutage) {
          for (const deferrableStartHour of deferrableStarts) {
            const candidate = clampPolicy(site, {
              id: "gridpulse-optimizer",
              name: "GridPulse verified dispatch",
              source: seedPolicy?.source === "llm" ? "llm" : "optimizer",
              batteryReserveSoc,
              batteryEmergencyFloor: Math.max(site.batteryMinSoc, 0.16),
              generatorStartSoc,
              generatorStopSoc: Math.min(0.9, generatorStartSoc + 0.22),
              precoolEnabled,
              precoolStartHour: 10.5,
              precoolEndHour: 14.5,
              precoolTargetC: 3.1,
              holdLowC: 3.4,
              holdHighC: 5.5,
              deferrableStartHour,
              deferrableEndHour: Math.min(17, deferrableStartHour + 5),
              shedDeferrableOnOutage: true,
              chargeFromGrid: true,
              chargeBatteryFromGenerator,
              generatorOnOutage,
              rationale:
                seedPolicy?.rationale ??
                "Deterministic search over reserve, generator hysteresis, pre-cooling, and deferrable windows, scored by the physics engine.",
            });
            const { score, feasible } = scorePlan(site, weather, candidate, evalScenarios);
            evaluated += 1;
            if (score < bestScore) {
              bestScore = score;
              best = candidate;
              bestFeasible = feasible;
            }
          }
          }
        }
      }
    }
  }

  if (!best) {
    throw new Error("Optimizer produced no candidate policy.");
  }

  return { policy: best, evaluated, feasible: bestFeasible, score: bestScore };
}

export function repairPolicy(
  site: SiteSpec,
  weather: WeatherBundle,
  proposal: DispatchPolicy,
  scenarios: Scenario[],
): OptimizerResult {
  const clamped = clampPolicy(site, proposal);
  const initial = scorePlan(site, weather, clamped, scenarios);
  if (initial.feasible) {
    return { policy: clamped, evaluated: scenarios.length, feasible: true, score: initial.score };
  }
  const searched = optimizePolicy(site, weather, scenarios, clamped);
  return {
    ...searched,
    policy: {
      ...searched.policy,
      source: proposal.source,
      rationale: `${proposal.rationale} Deterministic repair adjusted set-points after the verifier rejected the raw proposal.`,
    },
  };
}
