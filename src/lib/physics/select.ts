import { optimizePolicy } from "@/lib/physics/optimizer";
import { clampPolicy, naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { nominalScenario } from "@/lib/physics/scenario";
import { simulate } from "@/lib/physics/simulate";
import type { DispatchPolicy, Scenario, SiteSpec, WeatherBundle } from "@/lib/physics/types";
import { findBreaches } from "@/lib/verifier/safety";

export type CandidateScore = {
  label: string;
  policy: DispatchPolicy;
  dieselL: number;
  breaches: number;
  requiredBreaches: number;
  maxColdC: number;
};

export type SelectionResult = {
  policy: DispatchPolicy;
  winnerLabel: string;
  evaluated: number;
  refined: boolean;
  ruleDieselL: number;
  ruleBreaches: number;
  llmDieselL: number | null;
  llmBreaches: number | null;
  finalDieselL: number;
  finalBreaches: number;
  candidates: Array<Omit<CandidateScore, "policy">>;
  summary: string;
};

const previousBest = new Map<string, DispatchPolicy>();

function previousKey(site: SiteSpec, scenario: Scenario): string {
  return `${site.id}|${scenario.id}`;
}

export function rememberBestPolicy(site: SiteSpec, scenario: Scenario, policy: DispatchPolicy) {
  previousBest.set(previousKey(site, scenario), policy);
}

export function recallBestPolicy(site: SiteSpec, scenario: Scenario): DispatchPolicy | null {
  return previousBest.get(previousKey(site, scenario)) ?? null;
}

export function resetPreviousBestForTests() {
  previousBest.clear();
}

function scoreCandidate(
  site: SiteSpec,
  weather: WeatherBundle,
  scenario: Scenario,
  required: Scenario[],
  label: string,
  policy: DispatchPolicy,
): CandidateScore {
  const clamped = clampPolicy(site, policy);
  const result = simulate(site, weather, clamped, scenario);
  const requiredBreaches = required.reduce((sum, item) => {
    if (item.id === scenario.id) return sum + findBreaches(site, result).length;
    return sum + findBreaches(site, simulate(site, weather, clamped, item)).length;
  }, 0);
  return {
    label,
    policy: clamped,
    dieselL: result.totals.dieselL,
    breaches: findBreaches(site, result).length,
    requiredBreaches,
    maxColdC: result.totals.maxColdC,
  };
}

function localRefinements(site: SiteSpec, seed: DispatchPolicy): DispatchPolicy[] {
  const base = clampPolicy(site, seed);
  const rules = ruleBasedPolicy(site);
  return [
    {
      ...base,
      generatorOnOutage: false,
      generatorStartSoc: Math.min(base.generatorStartSoc, rules.generatorStartSoc),
      shedDeferrableOnOutage: true,
    },
    {
      ...base,
      generatorOnOutage: false,
      precoolEnabled: true,
      precoolTargetC: 3.1,
      shedDeferrableOnOutage: true,
    },
    {
      ...rules,
      precoolEnabled: seed.precoolEnabled,
      precoolTargetC: seed.precoolTargetC,
      precoolStartHour: seed.precoolStartHour,
      precoolEndHour: seed.precoolEndHour,
      rationale: seed.rationale,
    },
    {
      ...base,
      chargeBatteryFromGenerator: true,
      generatorOnOutage: false,
      shedDeferrableOnOutage: true,
    },
  ].map((policy, index) =>
    clampPolicy(site, {
      ...policy,
      id: `gridpulse-local-${index + 1}`,
      name: "GridPulse locally refined dispatch",
      source: seed.source,
    }),
  );
}

function better(a: CandidateScore, b: CandidateScore): boolean {
  if (a.requiredBreaches !== b.requiredBreaches) return a.requiredBreaches < b.requiredBreaches;
  if (a.breaches !== b.breaches) return a.breaches < b.breaches;
  if (Math.abs(a.dieselL - b.dieselL) > 1e-9) return a.dieselL < b.dieselL;
  return a.maxColdC < b.maxColdC;
}

export function refineAndSelectPlan(args: {
  site: SiteSpec;
  weather: WeatherBundle;
  scenario: Scenario;
  llmPolicy?: DispatchPolicy | null;
  extraScenarios?: Scenario[];
}): SelectionResult {
  const { site, weather, scenario } = args;
  const rule = ruleBasedPolicy(site);
  const naive = naivePolicy(site);
  const previous = recallBestPolicy(site, scenario);
  const required = [nominalScenario(), scenario, ...(args.extraScenarios ?? [])].filter(
    (item, index, list) => list.findIndex((other) => other.id === item.id) === index,
  );
  const optimized = optimizePolicy(site, weather, [scenario, nominalScenario()]);

  const raw: Array<{ label: string; policy: DispatchPolicy }> = [
    { label: "rule-based baseline", policy: rule },
    { label: "naive baseline", policy: naive },
    { label: "deterministic optimizer", policy: optimized.policy },
  ];
  if (args.llmPolicy) {
    raw.push({ label: "raw LLM proposal", policy: args.llmPolicy });
    localRefinements(site, args.llmPolicy).forEach((policy, index) => {
      raw.push({ label: `local refinement ${index + 1} of the LLM proposal`, policy });
    });
  }
  if (previous) raw.push({ label: "previous best plan", policy: previous });

  const scored = raw.map((item) => scoreCandidate(site, weather, scenario, required, item.label, item.policy));
  const ruleScore = scored.find((item) => item.label === "rule-based baseline")!;
  const llmScore = scored.find((item) => item.label === "raw LLM proposal") ?? null;

  const ruleSafe = ruleScore.breaches === 0 && ruleScore.requiredBreaches === 0;
  const eligible = scored.filter((item) => {
    if (ruleSafe && (item.breaches > 0 || item.requiredBreaches > 0)) return false;
    if (ruleSafe && item.dieselL - ruleScore.dieselL > 1e-9) return false;
    return true;
  });
  const pool = eligible.length > 0 ? eligible : [ruleScore];
  const winner = pool.reduce((best, item) => (better(item, best) ? item : best));

  const refined = Boolean(args.llmPolicy) && winner.label !== "raw LLM proposal";
  const policy: DispatchPolicy = {
    ...winner.policy,
    id: args.llmPolicy ? "gridpulse-selected" : winner.policy.id === "rule-based" ? "gridpulse-rule-floor" : winner.policy.id,
    name: args.llmPolicy ? "GridPulse verified dispatch" : winner.policy.name === "Rule-based hybrid" ? "GridPulse rule-floor dispatch" : winner.policy.name,
    source: args.llmPolicy
      ? winner.label === "raw LLM proposal" || winner.label.startsWith("local refinement")
        ? "llm"
        : winner.policy.source === "rule-based" || winner.policy.source === "naive"
          ? "optimizer"
          : winner.policy.source
      : winner.policy.source === "naive" || winner.policy.source === "rule-based"
        ? "optimizer"
        : winner.policy.source,
    rationale: args.llmPolicy
      ? `${args.llmPolicy.rationale} The physics selector scored this proposal against the rule-based baseline and kept ${winner.label}.`
      : `${winner.policy.rationale} Selected ${winner.label} after scoring the rule-based baseline on the same scenario.`,
  };

  rememberBestPolicy(site, scenario, policy);

  const llmBit =
    llmScore == null
      ? "No LLM proposal was available."
      : `Raw LLM proposal used ${llmScore.dieselL.toFixed(2)} L with ${llmScore.breaches} primary breach(es).`;
  const summary = `${llmBit} Rule-based baseline used ${ruleScore.dieselL.toFixed(2)} L with ${ruleScore.breaches} primary breach(es). Selected ${winner.label} at ${winner.dieselL.toFixed(2)} L with ${winner.breaches} primary breach(es). When the rule-based controller is safe on this scenario, the shipped plan uses no more diesel than that baseline.`;

  return {
    policy,
    winnerLabel: winner.label,
    evaluated: scored.length + optimized.evaluated,
    refined,
    ruleDieselL: ruleScore.dieselL,
    ruleBreaches: ruleScore.breaches,
    llmDieselL: llmScore?.dieselL ?? null,
    llmBreaches: llmScore?.breaches ?? null,
    finalDieselL: winner.dieselL,
    finalBreaches: winner.breaches,
    candidates: scored.map((item) => ({
      label: item.label,
      dieselL: item.dieselL,
      breaches: item.breaches,
      requiredBreaches: item.requiredBreaches,
      maxColdC: item.maxColdC,
    })),
    summary,
  };
}
