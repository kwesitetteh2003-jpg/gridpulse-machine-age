import { compareControllers } from "@/lib/compare";
import { optimizePolicy } from "@/lib/physics/optimizer";
import { naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { monteCarloScenarios } from "@/lib/physics/scenario";
import { simulate } from "@/lib/physics/simulate";
import type { SiteSpec, WeatherBundle } from "@/lib/physics/types";
import { findBreaches } from "@/lib/verifier/safety";

export type BenchmarkCityResult = {
  siteId: string;
  name: string;
  country: string;
  weatherFetchedAt: string;
  scenarios: number;
  controllers: Record<
    "naive" | "rule-based" | "gridpulse",
    {
      breachScenarios: number;
      breachRate: number;
      meanDieselL: number;
      meanCo2Kg: number;
      meanCostUsd: number;
      meanMaxColdC: number;
      meanUnmetCriticalKwh: number;
    }
  >;
  dieselReductionVsNaive: number;
  co2ReductionVsNaive: number;
};

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

export function benchmarkSite(site: SiteSpec, weather: WeatherBundle, scenarioCount: number, seed = 20270101): BenchmarkCityResult {
  const scenarios = monteCarloScenarios(site, weather, scenarioCount, seed);
  const optimized = optimizePolicy(site, weather, scenarios.slice(0, 6));
  const policies = {
    naive: naivePolicy(site),
    "rule-based": ruleBasedPolicy(site),
    gridpulse: optimized.policy,
  } as const;

  const controllers = {
    naive: { breachScenarios: 0, diesel: [] as number[], co2: [] as number[], cost: [] as number[], maxCold: [] as number[], unmet: [] as number[] },
    "rule-based": { breachScenarios: 0, diesel: [] as number[], co2: [] as number[], cost: [] as number[], maxCold: [] as number[], unmet: [] as number[] },
    gridpulse: { breachScenarios: 0, diesel: [] as number[], co2: [] as number[], cost: [] as number[], maxCold: [] as number[], unmet: [] as number[] },
  };

  for (const scenario of scenarios) {
    (Object.keys(policies) as Array<keyof typeof policies>).forEach((key) => {
      const result = simulate(site, weather, policies[key], scenario);
      const bucket = controllers[key];
      if (findBreaches(site, result).length > 0) bucket.breachScenarios += 1;
      bucket.diesel.push(result.totals.dieselL);
      bucket.co2.push(result.totals.co2Kg);
      bucket.cost.push(result.totals.costUsd);
      bucket.maxCold.push(result.totals.maxColdC);
      bucket.unmet.push(result.totals.unmetCriticalKwh);
    });
  }

  const summarize = (key: keyof typeof controllers) => ({
    breachScenarios: controllers[key].breachScenarios,
    breachRate: controllers[key].breachScenarios / scenarioCount,
    meanDieselL: mean(controllers[key].diesel),
    meanCo2Kg: mean(controllers[key].co2),
    meanCostUsd: mean(controllers[key].cost),
    meanMaxColdC: mean(controllers[key].maxCold),
    meanUnmetCriticalKwh: mean(controllers[key].unmet),
  });

  const naive = summarize("naive");
  const gridpulse = summarize("gridpulse");
  return {
    siteId: site.id,
    name: site.name,
    country: site.country,
    weatherFetchedAt: weather.fetchedAt,
    scenarios: scenarioCount,
    controllers: {
      naive,
      "rule-based": summarize("rule-based"),
      gridpulse,
    },
    dieselReductionVsNaive: naive.meanDieselL === 0 ? 0 : (naive.meanDieselL - gridpulse.meanDieselL) / naive.meanDieselL,
    co2ReductionVsNaive: naive.meanCo2Kg === 0 ? 0 : (naive.meanCo2Kg - gridpulse.meanCo2Kg) / naive.meanCo2Kg,
  };
}

export function benchmarkPreview(site: SiteSpec, weather: WeatherBundle, policy = optimizePolicy(site, weather, monteCarloScenarios(site, weather, 4)).policy) {
  return compareControllers(site, weather, monteCarloScenarios(site, weather, 1)[0], policy);
}
