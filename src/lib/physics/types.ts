export const STEPS = 96;
export const DT_HOURS = 0.25;
export const COLD_MIN_C = 2;
export const COLD_MAX_C = 8;

export type SiteSpec = {
  id: string;
  name: string;
  locality: string;
  country: string;
  region: "ghana" | "africa" | "global";
  latitude: number;
  longitude: number;
  timezone: string;
  clinicProfile: string;
  pvKwp: number;
  batteryKwh: number;
  batteryMaxChargeKw: number;
  batteryMaxDischargeKw: number;
  batteryChargeEff: number;
  batteryDischargeEff: number;
  batteryMinSoc: number;
  inverterKw: number;
  generatorKw: number;
  generatorIdleLph: number;
  generatorSlopeLPerKwh: number;
  dieselKgCo2PerL: number;
  dieselPriceUsdPerL: number;
  gridPriceUsdPerKwh: number;
  fuelReserveL: number;
  coldRoom: {
    startTempC: number;
    thermalCapacityKwhPerC: number;
    thermalResistanceCPerKw: number;
    compressorKw: number;
    cop: number;
    standbyKw: number;
    doorHeatKw: number;
    minC: number;
    maxC: number;
  };
  loads: {
    criticalKw: number;
    deferrableKw: number;
    defaultDeferrableStartHour: number;
    defaultDeferrableEndHour: number;
  };
};

export type WeatherHour = {
  time: string;
  temperatureC: number;
  humidityPct: number;
  cloudCoverPct: number;
  ghiWm2: number;
  dniWm2: number;
  dhiWm2: number;
  windKmh: number;
  precipMm: number;
};

export type WeatherStep = {
  index: number;
  hour: number;
  timeIso: string;
  timeLabel: string;
  temperatureC: number;
  humidityPct: number;
  cloudCoverPct: number;
  ghiWm2: number;
  windKmh: number;
  precipMm: number;
};

export type WeatherBundle = {
  source: "open-meteo";
  sourceUrl: string;
  fetchedAt: string;
  latitude: number;
  longitude: number;
  timezone: string;
  elevationM: number | null;
  hours: WeatherHour[];
  steps: WeatherStep[];
};

export type PolicySource = "naive" | "rule-based" | "llm" | "optimizer" | "fallback-optimizer";

export type DispatchPolicy = {
  id: string;
  name: string;
  source: PolicySource;
  batteryReserveSoc: number;
  batteryEmergencyFloor: number;
  generatorStartSoc: number;
  generatorStopSoc: number;
  precoolEnabled: boolean;
  precoolStartHour: number;
  precoolEndHour: number;
  precoolTargetC: number;
  holdLowC: number;
  holdHighC: number;
  deferrableStartHour: number;
  deferrableEndHour: number;
  shedDeferrableOnOutage: boolean;
  chargeFromGrid: boolean;
  chargeBatteryFromGenerator: boolean;
  generatorOnOutage: boolean;
  rationale: string;
};

export type OutageWindow = {
  startStep: number;
  endStep: number;
};

export type CloudWindow = {
  startStep: number;
  endStep: number;
  factor: number;
};

export type Scenario = {
  id: string;
  name: string;
  kind: "nominal" | "injected" | "chaos" | "monte-carlo" | "severe";
  outages: OutageWindow[];
  cloudWindows: CloudWindow[];
  doorOpenSteps: number[];
  initialSoc?: number;
  initialColdC?: number;
  fuelCapL?: number;
};

export type StepResult = {
  index: number;
  timeLabel: string;
  hour: number;
  gridAvailable: boolean;
  ghiWm2: number;
  tAmbC: number;
  pvKw: number;
  loadCriticalKw: number;
  loadDeferrableKw: number;
  compressorKw: number;
  demandKw: number;
  batterySoc: number;
  batteryKw: number;
  gridKw: number;
  generatorKw: number;
  unmetKw: number;
  unmetCriticalKw: number;
  coldRoomC: number;
  dieselLCumulative: number;
  dieselLStep: number;
  doorOpen: boolean;
  compressorOn: boolean;
};

export type SimTotals = {
  dieselL: number;
  co2Kg: number;
  gridKwh: number;
  pvKwh: number;
  genKwh: number;
  batteryThroughputKwh: number;
  unmetKwh: number;
  unmetCriticalKwh: number;
  costUsd: number;
  minColdC: number;
  maxColdC: number;
  minSoc: number;
  maxSoc: number;
  coldBreachSteps: number;
  criticalShedSteps: number;
  batteryFloorBreaches: number;
  firstColdBreachLabel: string | null;
};

export type SimResult = {
  policy: DispatchPolicy;
  scenario: Scenario;
  steps: StepResult[];
  totals: SimTotals;
};

export type Breach = {
  kind: "cold-high" | "cold-low" | "critical-shed" | "battery-floor" | "unmet-load";
  step: number;
  timeLabel: string;
  value: number;
  limit: number;
  detail: string;
};

export type ScenarioVerdict = {
  scenarioId: string;
  name: string;
  kind: Scenario["kind"];
  passed: boolean;
  breaches: Breach[];
  totals: SimTotals;
};

export type GuaranteeLevel = "verified" | "failed" | "cannot-guarantee";

export type VerificationReport = {
  guarantee: GuaranteeLevel;
  verified: boolean;
  requiredPassed: boolean;
  residualRisk: boolean;
  scenarios: ScenarioVerdict[];
  summary: string;
  margins: {
    coldHighC: number;
    coldLowC: number;
    minSoc: number;
  };
};

export type ControllerId = "naive" | "rule-based" | "gridpulse";

export type ComparisonRow = {
  controller: ControllerId;
  label: string;
  dieselL: number;
  co2Kg: number;
  costUsd: number;
  coldBreachSteps: number;
  minColdC: number;
  maxColdC: number;
  minSoc: number;
  unmetCriticalKwh: number;
  verified: boolean;
};
