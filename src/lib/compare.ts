import { naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { simulate } from "@/lib/physics/simulate";
import type { ComparisonRow, DispatchPolicy, Scenario, SiteSpec, WeatherBundle } from "@/lib/physics/types";
import { findBreaches } from "@/lib/verifier/safety";

export function compareControllers(
  site: SiteSpec,
  weather: WeatherBundle,
  scenario: Scenario,
  gridpulse: DispatchPolicy,
): ComparisonRow[] {
  const plans: Array<{ controller: ComparisonRow["controller"]; label: string; policy: DispatchPolicy }> = [
    { controller: "naive", label: "Naive inverter UPS", policy: naivePolicy(site) },
    { controller: "rule-based", label: "Rule-based hybrid", policy: ruleBasedPolicy(site) },
    { controller: "gridpulse", label: "GridPulse", policy: gridpulse },
  ];
  return plans.map(({ controller, label, policy }) => {
    const result = simulate(site, weather, policy, scenario);
    return {
      controller,
      label,
      dieselL: result.totals.dieselL,
      co2Kg: result.totals.co2Kg,
      costUsd: result.totals.costUsd,
      coldBreachSteps: result.totals.coldBreachSteps,
      minColdC: result.totals.minColdC,
      maxColdC: result.totals.maxColdC,
      minSoc: result.totals.minSoc,
      unmetCriticalKwh: result.totals.unmetCriticalKwh,
      verified: findBreaches(site, result).length === 0,
    };
  });
}
