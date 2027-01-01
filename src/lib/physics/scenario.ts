import { hashString, mulberry32 } from "@/lib/physics/rng";
import { STEPS, type CloudWindow, type OutageWindow, type Scenario, type SiteSpec, type WeatherBundle } from "@/lib/physics/types";
import { stepIndexForLocalHour } from "@/lib/weather/interpolate";

export function hourToStep(hour: number, weather?: WeatherBundle): number {
  if (weather?.steps?.length) return stepIndexForLocalHour(weather.steps, hour);
  return Math.max(0, Math.min(STEPS, Math.round(hour * 4)));
}

function durationToSteps(durationHours: number): number {
  return Math.max(1, Math.round(durationHours * 4));
}

export function nominalScenario(): Scenario {
  return {
    id: "nominal",
    name: "Grid available all day",
    kind: "nominal",
    outages: [],
    cloudWindows: [],
    doorOpenSteps: [],
  };
}

export function injectedOutageScenario(startHour: number, durationHours: number, weather?: WeatherBundle): Scenario {
  const startStep = hourToStep(startHour, weather);
  const endStep = Math.min(STEPS, startStep + durationToSteps(durationHours));
  return {
    id: `inject-outage-${startHour}-${durationHours}`,
    name: `Injected ${durationHours}-hour blackout from ${String(Math.floor(startHour)).padStart(2, "0")}:00`,
    kind: "injected",
    outages: [{ startStep, endStep }],
    cloudWindows: [],
    doorOpenSteps: [],
  };
}

export function injectedCloudScenario(startHour: number, durationHours: number, factor = 0.25, weather?: WeatherBundle): Scenario {
  const startStep = hourToStep(startHour, weather);
  const endStep = Math.min(STEPS, startStep + durationToSteps(durationHours));
  return {
    id: `inject-cloud-${startHour}-${durationHours}`,
    name: `Injected cloud drop from ${String(Math.floor(startHour)).padStart(2, "0")}:00`,
    kind: "injected",
    outages: [],
    cloudWindows: [{ startStep, endStep, factor }],
    doorOpenSteps: [],
  };
}

export function combineScenarios(base: Scenario, extra: Scenario): Scenario {
  return {
    id: `${base.id}+${extra.id}`,
    name: `${base.name} + ${extra.name}`,
    kind: extra.kind === "nominal" ? base.kind : extra.kind,
    outages: [...base.outages, ...extra.outages],
    cloudWindows: [...base.cloudWindows, ...extra.cloudWindows],
    doorOpenSteps: [...new Set([...base.doorOpenSteps, ...extra.doorOpenSteps])],
    initialSoc: extra.initialSoc ?? base.initialSoc,
    initialColdC: extra.initialColdC ?? base.initialColdC,
  };
}

export function severeOvernightScenario(weather?: WeatherBundle): Scenario {
  const start = hourToStep(18, weather);
  return {
    id: "severe-overnight",
    name: "Severe 12-hour overnight outage with evening door-open spike",
    kind: "severe",
    outages: [{ startStep: start, endStep: Math.min(STEPS, start + durationToSteps(12)) }],
    cloudWindows: [{ startStep: hourToStep(13, weather), endStep: hourToStep(17, weather), factor: 0.35 }],
    doorOpenSteps: [hourToStep(18.5, weather), hourToStep(18.75, weather), hourToStep(19, weather)],
  };
}

export function defaultDemoScenario(weather?: WeatherBundle): Scenario {
  return injectedOutageScenario(17, 6, weather);
}

export function fuelStarvedScenario(weather?: WeatherBundle): Scenario {
  const base = severeOvernightScenario(weather);
  return {
    ...base,
    id: "fuel-starved-overnight",
    name: "Fuel-starved 12-hour overnight outage with only 2.5 L diesel remaining",
    kind: "severe",
    fuelCapL: 2.5,
    initialSoc: 0.4,
  };
}

function mergeOutages(windows: OutageWindow[]): OutageWindow[] {
  const sorted = [...windows].sort((a, b) => a.startStep - b.startStep);
  const merged: OutageWindow[] = [];
  for (const window of sorted) {
    const last = merged[merged.length - 1];
    if (!last || window.startStep > last.endStep) merged.push({ ...window });
    else last.endStep = Math.max(last.endStep, window.endStep);
  }
  return merged;
}

export function monteCarloScenarios(site: SiteSpec, weather: WeatherBundle, count: number, seed = 20270101): Scenario[] {
  const rand = mulberry32(seed ^ hashString(site.id));
  const eveningBias = site.region === "ghana" || site.country === "Nigeria" ? 0.72 : 0.45;
  const scenarios: Scenario[] = [];
  for (let i = 0; i < count; i += 1) {
    const outages: OutageWindow[] = [];
    const cloudWindows: CloudWindow[] = [];
    const doorOpenSteps: number[] = [];
    const outageCount = rand() < 0.18 ? 0 : rand() < 0.7 ? 1 : 2;
    for (let k = 0; k < outageCount; k += 1) {
      const durationH = 1.5 + rand() * (site.region === "ghana" ? 8 : 5);
      const startH = rand() < eveningBias ? 15 + rand() * 7 : rand() * 20;
      const startStep = hourToStep(startH, weather);
      const endStep = Math.min(STEPS, startStep + durationToSteps(durationH));
      if (endStep > startStep) outages.push({ startStep, endStep });
    }
    if (rand() < 0.55) {
      const startH = 10 + rand() * 6;
      cloudWindows.push({
        startStep: hourToStep(startH, weather),
        endStep: Math.min(STEPS, hourToStep(startH, weather) + durationToSteps(1.5 + rand() * 3)),
        factor: 0.15 + rand() * 0.4,
      });
    }
    const doorEvents = Math.floor(rand() * 5);
    for (let d = 0; d < doorEvents; d += 1) {
      doorOpenSteps.push(hourToStep(8 + rand() * 10, weather));
    }
    const cloudyDay = weather.steps.reduce((sum, step) => sum + step.ghiWm2, 0) / weather.steps.length < 180;
    scenarios.push({
      id: `mc-${i + 1}`,
      name: `Monte Carlo ${i + 1}${cloudyDay ? " (low-irradiance day)" : ""}`,
      kind: "monte-carlo",
      outages: mergeOutages(outages),
      cloudWindows,
      doorOpenSteps,
      initialSoc: 0.45 + rand() * 0.5,
    });
  }
  return scenarios;
}

export function gridAvailableAt(scenario: Scenario, step: number): boolean {
  return !scenario.outages.some((window) => step >= window.startStep && step < window.endStep);
}

export function cloudFactorAt(scenario: Scenario, step: number): number {
  return scenario.cloudWindows.reduce((factor, window) => {
    if (step >= window.startStep && step < window.endStep) return factor * window.factor;
    return factor;
  }, 1);
}

export function doorOpenAt(scenario: Scenario, step: number): boolean {
  return scenario.doorOpenSteps.includes(step);
}
