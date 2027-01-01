import { cacheGet, cacheKey, cacheSet } from "@/lib/agents/cache";
import { llmConfigured, readLlmConfig } from "@/lib/agents/config";
import { beginDispatchCallBudget, callStructuredLlm, dispatchCallsUsed, parseJsonObject } from "@/lib/agents/llm";
import { chaosJsonSchema, chaosSchema, strategistJsonSchema, strategistSchema } from "@/lib/agents/schemas";
import { compareControllers } from "@/lib/compare";
import { compileEdgePolicy, type EdgePolicyBundle } from "@/lib/compiler/edge-policy";
import { clampPolicy, naivePolicy, ruleBasedPolicy } from "@/lib/physics/policies";
import { refineAndSelectPlan, type SelectionResult } from "@/lib/physics/select";
import { simulate, summarizeWeather } from "@/lib/physics/simulate";
import {
  combineScenarios,
  hourToStep,
  injectedCloudScenario,
  injectedOutageScenario,
  monteCarloScenarios,
  nominalScenario,
  severeOvernightScenario,
  fuelStarvedScenario,
} from "@/lib/physics/scenario";
import type {
  ComparisonRow,
  DispatchPolicy,
  Scenario,
  SimResult,
  SiteSpec,
  VerificationReport,
  WeatherBundle,
} from "@/lib/physics/types";
import { verifyPolicy } from "@/lib/verifier/safety";
import { weatherFingerprint } from "@/lib/weather/open-meteo";

export type AgentTraceEvent = {
  id: string;
  agent: "forecaster" | "strategist" | "chaos" | "selector" | "verifier" | "compiler" | "fallback";
  title: string;
  detail: string;
  status: "ok" | "warn" | "reject" | "info";
  model?: string;
  latencyMs?: number;
};

export type DispatchRequest = {
  site: SiteSpec;
  weather: WeatherBundle;
  injectOutage: boolean;
  outageStartHour: number;
  outageDurationHours: number;
  injectCloud: boolean;
  cloudStartHour: number;
  cloudDurationHours: number;
  forceFallback?: boolean;
};

export type DispatchResponse = {
  mode: "live-llm" | "cached-llm" | "fallback";
  fallbackReason: string | null;
  model: string | null;
  usedFallbackModel: boolean;
  weather: WeatherBundle;
  weatherSummary: ReturnType<typeof summarizeWeather>;
  scenario: Scenario;
  policy: DispatchPolicy;
  simulation: SimResult;
  naive: SimResult;
  ruleBased: SimResult;
  comparison: ComparisonRow[];
  verification: VerificationReport;
  chaosNotes: string[];
  trace: AgentTraceEvent[];
  edgePolicy: EdgePolicyBundle;
  llmConfigured: boolean;
  selection: {
    winnerLabel: string;
    evaluated: number;
    refined: boolean;
    ruleDieselL: number;
    ruleBreaches: number;
    llmDieselL: number | null;
    llmBreaches: number | null;
    finalDieselL: number;
    finalBreaches: number;
    summary: string;
    candidates: SelectionResult["candidates"];
  };
};

function hourlyDigest(weather: WeatherBundle): string {
  return weather.hours
    .slice(0, 24)
    .map(
      (hour) =>
        `${hour.time.slice(11, 16)} T=${hour.temperatureC.toFixed(1)}C GHI=${Math.round(hour.ghiWm2)} cloud=${Math.round(hour.cloudCoverPct)}% rain=${hour.precipMm.toFixed(1)}`,
    )
    .join("; ");
}

function buildScenario(request: DispatchRequest): Scenario {
  let scenario = nominalScenario();
  if (request.injectOutage) {
    scenario = combineScenarios(
      scenario,
      injectedOutageScenario(request.outageStartHour, request.outageDurationHours, request.weather),
    );
    scenario.kind = "injected";
  } else {
    scenario = nominalScenario();
  }
  if (request.injectCloud) {
    const cloud = injectedCloudScenario(request.cloudStartHour, request.cloudDurationHours, 0.25, request.weather);
    scenario = request.injectOutage ? combineScenarios(scenario, cloud) : cloud;
    scenario.kind = "injected";
  }
  return scenario;
}

function chaosToScenarios(output: ReturnType<typeof chaosSchema.parse>, weather: WeatherBundle): Scenario[] {
  return output.scenarios.map((item, index) => {
    const start = Math.max(0, Math.min(23, item.outageStartHour));
    const duration = Math.max(0, Math.min(12, item.outageDurationHours));
    const cloudStart = Math.max(0, Math.min(23, item.cloudStartHour));
    const cloudDuration = Math.max(0, Math.min(8, item.cloudDurationHours));
    const startStep = hourToStep(start, weather);
    const cloudStep = hourToStep(cloudStart, weather);
    return {
      id: `chaos-${index + 1}`,
      name: item.name,
      kind: "chaos" as const,
      outages: duration > 0 ? [{ startStep, endStep: Math.min(96, startStep + Math.round(duration * 4)) }] : [],
      cloudWindows:
        cloudDuration > 0
          ? [
              {
                startStep: cloudStep,
                endStep: Math.min(96, cloudStep + Math.round(cloudDuration * 4)),
                factor: Math.max(0.05, Math.min(0.9, item.cloudFactor)),
              },
            ]
          : [],
      doorOpenSteps: item.doorOpenHours
        .map((hour) => hourToStep(hour, weather))
        .filter((step) => step >= 0 && step < 96),
    };
  });
}

function policyFromStrategist(site: SiteSpec, raw: ReturnType<typeof strategistSchema.parse>): DispatchPolicy {
  return clampPolicy(site, {
    id: "gridpulse-llm",
    name: "GridPulse LLM dispatch",
    source: "llm",
    batteryReserveSoc: raw.batteryReserveSoc,
    batteryEmergencyFloor: raw.batteryEmergencyFloor,
    generatorStartSoc: raw.generatorStartSoc,
    generatorStopSoc: raw.generatorStopSoc,
    precoolEnabled: raw.precoolEnabled,
    precoolStartHour: raw.precoolStartHour,
    precoolEndHour: raw.precoolEndHour,
    precoolTargetC: raw.precoolTargetC,
    holdLowC: raw.holdLowC,
    holdHighC: raw.holdHighC,
    deferrableStartHour: raw.deferrableStartHour,
    deferrableEndHour: raw.deferrableEndHour,
    shedDeferrableOnOutage: raw.shedDeferrableOnOutage,
    chargeFromGrid: raw.chargeFromGrid,
    chargeBatteryFromGenerator: raw.chargeBatteryFromGenerator,
    generatorOnOutage: raw.generatorOnOutage,
    rationale: raw.rationale,
  });
}

function requiredScenarios(primary: Scenario, chaos: Scenario[]): Scenario[] {
  return [nominalScenario(), primary, ...chaos];
}

function residualScenarios(site: SiteSpec, weather: WeatherBundle): Scenario[] {
  return [severeOvernightScenario(weather), fuelStarvedScenario(weather), ...monteCarloScenarios(site, weather, 8, 20270101)];
}

async function runStrategist(
  site: SiteSpec,
  weather: WeatherBundle,
  scenario: Scenario,
  revisionNotes: string | null,
): Promise<{ policy: DispatchPolicy | null; event: AgentTraceEvent; model: string | null; usedFallbackModel: boolean; error: string | null }> {
  const summary = summarizeWeather(weather);
  const naive = simulate(site, weather, naivePolicy(site), scenario);
  const rules = simulate(site, weather, ruleBasedPolicy(site), scenario);
  const user = [
    `Site ${site.name} (${site.locality}, ${site.country}) lat=${site.latitude} lon=${site.longitude}`,
    `Hardware: PV ${site.pvKwp} kWp, battery ${site.batteryKwh} kWh, generator ${site.generatorKw} kW, cold room start ${site.coldRoom.startTempC}°C, envelope 2-8°C, critical load ${site.loads.criticalKw} kW, deferrable ${site.loads.deferrableKw} kW.`,
    `Live Open-Meteo digest: peak GHI ${summary.peakGhiWm2.toFixed(0)} W/m² at ${summary.peakHour}, afternoon mean GHI ${summary.afternoonMeanGhiWm2.toFixed(0)}, ambient ${summary.minTempC.toFixed(1)}-${summary.maxTempC.toFixed(1)}°C, insolation ${summary.dailyInsolationKwhM2.toFixed(2)} kWh/m².`,
    `Hourly: ${hourlyDigest(weather)}`,
    `Primary scenario: ${scenario.name}; outages=${JSON.stringify(scenario.outages)}; clouds=${JSON.stringify(scenario.cloudWindows)}.`,
    `Naive baseline diesel ${naive.totals.dieselL.toFixed(2)} L, cold max ${naive.totals.maxColdC.toFixed(2)}°C, breaches ${naive.totals.coldBreachSteps}.`,
    `Rule-based diesel ${rules.totals.dieselL.toFixed(2)} L, cold max ${rules.totals.maxColdC.toFixed(2)}°C, breaches ${rules.totals.coldBreachSteps}.`,
    "Propose a 24-hour dispatch policy. Keep vaccines in 2-8°C, never shed critical load, and use as little diesel as the physics allows. batteryReserveSoc is the minimum SoC to hold while the grid is up (0-1). generatorOnOutage=true starts diesel as soon as the grid fails and usually wastes fuel. A later physics selector will discard any safe plan that uses more diesel than the rule-based baseline. Hours are local 0-24.",
    revisionNotes ? `Verifier rejection to repair: ${revisionNotes}` : "This is the first proposal.",
  ].join("\n");

  const result = await callStructuredLlm(
    [
      {
        role: "system",
        content:
          "You are the GridPulse Dispatch Strategist for clinic microgrids. Return only JSON matching the schema. Do not invent sensor readings. Use the supplied live weather and simulated baseline numbers.",
      },
      { role: "user", content: user },
    ],
    strategistJsonSchema,
  );

  if (!result.ok || !result.content) {
    return {
      policy: null,
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: result.error,
      event: {
        id: revisionNotes ? "strategist-revise" : "strategist",
        agent: "strategist",
        title: revisionNotes ? "Strategist revision failed" : "Strategist unavailable",
        detail: result.error || "No completion.",
        status: "warn",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  }

  try {
    const parsed = strategistSchema.parse(parseJsonObject(result.content));
    const policy = policyFromStrategist(site, parsed);
    return {
      policy,
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: null,
      event: {
        id: revisionNotes ? "strategist-revise" : "strategist",
        agent: "strategist",
        title: revisionNotes ? "Strategist revised the plan" : "Strategist proposed a dispatch plan",
        detail: `${parsed.rationale} Risks: ${parsed.risks.join(" | ") || "none stated"}. Reserve ${(policy.batteryReserveSoc * 100).toFixed(0)}%, generator start ${(policy.generatorStartSoc * 100).toFixed(0)}%, precool ${policy.precoolEnabled ? `${policy.precoolTargetC.toFixed(1)}°C` : "off"}.`,
        status: "ok",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  } catch (error) {
    return {
      policy: null,
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: error instanceof Error ? error.message : "Strategist JSON failed validation.",
      event: {
        id: "strategist-invalid",
        agent: "strategist",
        title: "Strategist output failed schema checks",
        detail: error instanceof Error ? error.message : "Invalid JSON",
        status: "warn",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  }
}

async function runChaos(
  site: SiteSpec,
  weather: WeatherBundle,
  policy: DispatchPolicy,
  scenario: Scenario,
): Promise<{ scenarios: Scenario[]; notes: string[]; event: AgentTraceEvent; model: string | null; usedFallbackModel: boolean; error: string | null }> {
  const summary = summarizeWeather(weather);
  const result = await callStructuredLlm(
    [
      {
        role: "system",
        content:
          "You are the GridPulse Adversarial Chaos agent. Invent plausible compound faults for this clinic using the live weather. Do not claim the faults have already happened. Return JSON only.",
      },
      {
        role: "user",
        content: [
          `Site ${site.name}, ${site.country}. Ambient ${summary.minTempC.toFixed(1)}-${summary.maxTempC.toFixed(1)}°C. Afternoon GHI ${summary.afternoonMeanGhiWm2.toFixed(0)} W/m². Mean cloud ${summary.meanCloudPct.toFixed(0)}%.`,
          `Current plan reserve ${(policy.batteryReserveSoc * 100).toFixed(0)}%, gen start ${(policy.generatorStartSoc * 100).toFixed(0)}%, precool ${policy.precoolEnabled}.`,
          `Primary scenario already under test: ${scenario.name}.`,
          "Return 3 scenarios with outageStartHour, outageDurationHours, cloudStartHour, cloudDurationHours, cloudFactor (0-1), doorOpenHours.",
        ].join("\n"),
      },
    ],
    chaosJsonSchema,
  );

  if (!result.ok || !result.content) {
    return {
      scenarios: [],
      notes: [],
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: result.error,
      event: {
        id: "chaos",
        agent: "chaos",
        title: "Chaos agent unavailable",
        detail: result.error || "No completion.",
        status: "warn",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  }

  try {
    const parsed = chaosSchema.parse(parseJsonObject(result.content));
    const scenarios = chaosToScenarios(parsed, weather);
    return {
      scenarios,
      notes: parsed.scenarios.map((item) => `${item.name}: ${item.whyPlausible}`),
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: null,
      event: {
        id: "chaos",
        agent: "chaos",
        title: "Chaos agent proposed stress scenarios",
        detail: `${parsed.rationale} ${parsed.scenarios.map((item) => item.name).join("; ")}`,
        status: "ok",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  } catch (error) {
    return {
      scenarios: [],
      notes: [],
      model: result.model,
      usedFallbackModel: result.usedFallbackModel,
      error: error instanceof Error ? error.message : "Chaos JSON invalid",
      event: {
        id: "chaos-invalid",
        agent: "chaos",
        title: "Chaos output failed schema checks",
        detail: error instanceof Error ? error.message : "Invalid JSON",
        status: "warn",
        model: result.model,
        latencyMs: result.latencyMs,
      },
    };
  }
}

function finishResponse(args: {
  mode: DispatchResponse["mode"];
  fallbackReason: string | null;
  model: string | null;
  usedFallbackModel: boolean;
  request: DispatchRequest;
  scenario: Scenario;
  policy: DispatchPolicy;
  verification: VerificationReport;
  chaosNotes: string[];
  trace: AgentTraceEvent[];
  selection: SelectionResult;
}): DispatchResponse {
  const { request, scenario, policy } = args;
  const simulation = simulate(request.site, request.weather, policy, scenario);
  const naive = simulate(request.site, request.weather, naivePolicy(request.site), scenario);
  const ruleBased = simulate(request.site, request.weather, ruleBasedPolicy(request.site), scenario);
  const comparison = compareControllers(request.site, request.weather, scenario, policy);
  const edgePolicy = compileEdgePolicy(request.site, request.weather, policy, args.verification);
  return {
    mode: args.mode,
    fallbackReason: args.fallbackReason,
    model: args.model,
    usedFallbackModel: args.usedFallbackModel,
    weather: request.weather,
    weatherSummary: summarizeWeather(request.weather),
    scenario,
    policy,
    simulation,
    naive,
    ruleBased,
    comparison,
    verification: args.verification,
    chaosNotes: args.chaosNotes,
    trace: args.trace,
    edgePolicy,
    llmConfigured: llmConfigured(),
    selection: {
      winnerLabel: args.selection.winnerLabel,
      evaluated: args.selection.evaluated,
      refined: args.selection.refined,
      ruleDieselL: args.selection.ruleDieselL,
      ruleBreaches: args.selection.ruleBreaches,
      llmDieselL: args.selection.llmDieselL,
      llmBreaches: args.selection.llmBreaches,
      finalDieselL: args.selection.finalDieselL,
      finalBreaches: args.selection.finalBreaches,
      summary: args.selection.summary,
      candidates: args.selection.candidates,
    },
  };
}

function verifierTraceStatus(report: VerificationReport): AgentTraceEvent["status"] {
  if (report.guarantee === "failed") return "reject";
  return "ok";
}

export async function runDispatch(request: DispatchRequest): Promise<DispatchResponse> {
  const scenario = buildScenario(request);
  const summary = summarizeWeather(request.weather);
  const trace: AgentTraceEvent[] = [
    {
      id: "forecaster",
      agent: "forecaster",
      title: "Forecaster ingested live Open-Meteo weather",
      detail: `Fetched ${request.weather.fetchedAt}. Peak GHI ${summary.peakGhiWm2.toFixed(0)} W/m² at ${summary.peakHour}. Ambient ${summary.minTempC.toFixed(1)}–${summary.maxTempC.toFixed(1)}°C. Daily insolation ${summary.dailyInsolationKwhM2.toFixed(2)} kWh/m². Facility loads and cold-room physics remain simulated.`,
      status: "ok",
    },
  ];

  const key = cacheKey([
    "dispatch-select-v1",
    request.site.id,
    weatherFingerprint(request.weather),
    scenario.id,
    request.injectOutage,
    request.outageStartHour,
    request.outageDurationHours,
    request.injectCloud,
    request.forceFallback ? "fallback" : "llm",
  ]);
  const cached = cacheGet<DispatchResponse>(key);
  if (cached && cached.mode !== "fallback") {
    return {
      ...cached,
      mode: cached.mode === "live-llm" ? "cached-llm" : cached.mode,
      trace: [
        {
          id: "cache",
          agent: "forecaster",
          title: "Served a cached dispatch for this weather fingerprint",
          detail: "Cache hit avoided another LLM call. Weather fingerprint and injection settings matched.",
          status: "info",
        },
        ...cached.trace,
      ],
    };
  }

  const useFallback = Boolean(request.forceFallback) || !llmConfigured();
  if (useFallback) {
    const reason = request.forceFallback
      ? "Fallback was requested."
      : "No LLM API key is configured on the server. Set LLM_API_KEY to enable live agents.";
    const selection = refineAndSelectPlan({
      site: request.site,
      weather: request.weather,
      scenario,
      extraScenarios: [nominalScenario()],
    });
    const policy: DispatchPolicy = {
      ...selection.policy,
      id: "gridpulse-fallback",
      name: "GridPulse deterministic fallback",
      source: "fallback-optimizer",
      rationale: `${selection.policy.rationale} FALLBACK: live LLM agents were not used.`,
    };
    const verification = verifyPolicy(
      request.site,
      request.weather,
      policy,
      requiredScenarios(scenario, []),
      residualScenarios(request.site, request.weather),
    );
    trace.push({
      id: "fallback",
      agent: "fallback",
      title: "Labeled deterministic fallback planner",
      detail: `${reason} The selector scored ${selection.evaluated} physics candidates, including the rule-based baseline. This is not an LLM result.`,
      status: "warn",
    });
    trace.push({
      id: "selector",
      agent: "selector",
      title: `Physics selector kept ${selection.winnerLabel}`,
      detail: selection.summary,
      status: "ok",
    });
    trace.push({
      id: "verifier",
      agent: "verifier",
      title:
        verification.guarantee === "cannot-guarantee"
          ? "Safety verifier: required plan held; residual risk disclosed"
          : `Safety verifier: ${verification.guarantee}`,
      detail: verification.summary,
      status: verifierTraceStatus(verification),
    });
    const response = finishResponse({
      mode: "fallback",
      fallbackReason: reason,
      model: null,
      usedFallbackModel: false,
      request,
      scenario,
      policy,
      verification,
      chaosNotes: [],
      trace,
      selection,
    });
    cacheSet(key, response, 5 * 60 * 1000);
    return response;
  }

  beginDispatchCallBudget(2);
  let model: string | null = readLlmConfig().model;
  let usedFallbackModel = false;
  const strategist = await runStrategist(request.site, request.weather, scenario, null);
  trace.push(strategist.event);
  model = strategist.model;
  usedFallbackModel = strategist.usedFallbackModel;

  if (!strategist.policy) {
    const fallbackRequest = { ...request, forceFallback: true };
    const fallback = await runDispatch(fallbackRequest);
    return {
      ...fallback,
      fallbackReason: strategist.error || "Strategist call failed.",
      trace: [...trace, ...fallback.trace.filter((event) => event.id !== "forecaster")],
    };
  }

  const chaos = await runChaos(request.site, request.weather, strategist.policy, scenario);
  trace.push(chaos.event);
  usedFallbackModel = usedFallbackModel || chaos.usedFallbackModel;
  if (chaos.model) model = chaos.model;

  let chaosScenarios = chaos.scenarios;
  if (chaosScenarios.length === 0) {
    chaosScenarios = monteCarloScenarios(request.site, request.weather, 3, 99).map((item, index) => ({
      ...item,
      id: `chaos-fallback-${index + 1}`,
      name: `Deterministic stress ${index + 1} (chaos LLM unavailable)`,
      kind: "chaos" as const,
    }));
    trace.push({
      id: "chaos-fallback",
      agent: "fallback",
      title: "Chaos LLM unavailable — deterministic stress scenarios used",
      detail: chaos.error || "Chaos agent did not return scenarios. Monte Carlo stress cases were substituted and labeled.",
      status: "warn",
    });
  }

  const selection = refineAndSelectPlan({
    site: request.site,
    weather: request.weather,
    scenario,
    llmPolicy: strategist.policy,
    extraScenarios: chaosScenarios,
  });
  const policy = selection.policy;
  trace.push({
    id: "selector",
    agent: "selector",
    title: selection.refined
      ? `Physics selector refined the LLM proposal to ${selection.winnerLabel}`
      : `Physics selector kept ${selection.winnerLabel}`,
    detail: `${selection.summary} LLM calls used this dispatch: ${dispatchCallsUsed()} of 2.`,
    status: "ok",
  });

  const verification = verifyPolicy(
    request.site,
    request.weather,
    policy,
    requiredScenarios(scenario, chaosScenarios),
    residualScenarios(request.site, request.weather),
  );
  trace.push({
    id: "verifier-1",
    agent: "verifier",
    title:
      verification.guarantee === "cannot-guarantee"
        ? "Safety verifier: required plan held; residual risk disclosed"
        : `Safety verifier: ${verification.guarantee}`,
    detail: verification.summary,
    status: verifierTraceStatus(verification),
  });

  trace.push({
    id: "compiler",
    agent: "compiler",
    title: "Offline edge policy compiled",
    detail: "Exported JSON rules, MQTT payload, Home Assistant stub, and a technician shift brief that can run without internet.",
    status: "ok",
  });

  const response = finishResponse({
    mode: "live-llm",
    fallbackReason: chaos.scenarios.length === 0 ? chaos.error : null,
    model,
    usedFallbackModel,
    request,
    scenario,
    policy,
    verification,
    chaosNotes: chaos.notes,
    trace,
    selection,
  });
  cacheSet(key, response);
  return response;
}

export function runBaselinePreview(site: SiteSpec, weather: WeatherBundle, scenario: Scenario) {
  const naive = simulate(site, weather, naivePolicy(site), scenario);
  const ruleBased = simulate(site, weather, ruleBasedPolicy(site), scenario);
  return { naive, ruleBased, weatherSummary: summarizeWeather(weather) };
}
