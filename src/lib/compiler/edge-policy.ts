import type { DispatchPolicy, SiteSpec, VerificationReport, WeatherBundle } from "@/lib/physics/types";

export type EdgePolicyBundle = {
  product: "GridPulse";
  version: 1;
  generatedAt: string;
  site: { id: string; name: string; latitude: number; longitude: number; timezone: string };
  weatherFetchedAt: string;
  guarantee: VerificationReport["guarantee"];
  verificationSummary: string;
  policy: DispatchPolicy;
  rules: Array<{ id: string; when: string; then: string }>;
  mqtt: { topic: string; payload: Record<string, unknown> };
  homeAssistant: string;
  shiftBrief: string;
};

export function compileEdgePolicy(
  site: SiteSpec,
  weather: WeatherBundle,
  policy: DispatchPolicy,
  verification: VerificationReport,
): EdgePolicyBundle {
  const rules = [
    {
      id: "reserve",
      when: "grid_available == true",
      then: `hold battery SoC >= ${(policy.batteryReserveSoc * 100).toFixed(0)}% ; charge from PV surplus${policy.chargeFromGrid ? " and grid" : ""}`,
    },
    {
      id: "outage-battery",
      when: "grid_available == false",
      then: `discharge battery down to ${(policy.batteryEmergencyFloor * 100).toFixed(0)}% ; shed deferrable loads = ${policy.shedDeferrableOnOutage}`,
    },
    {
      id: "generator",
      when: `grid_available == false AND (soc <= ${(policy.generatorStartSoc * 100).toFixed(0)}% OR unmet_load)`,
      then: `start generator; diesel-on-outage=${policy.generatorOnOutage}; stop when soc >= ${(policy.generatorStopSoc * 100).toFixed(0)}% and load is covered; charge battery from generator = ${policy.chargeBatteryFromGenerator}`,
    },
    {
      id: "cold-room",
      when: policy.precoolEnabled
        ? `hour in [${policy.precoolStartHour}, ${policy.precoolEndHour})`
        : "always",
      then: policy.precoolEnabled
        ? `pre-cool toward ${policy.precoolTargetC.toFixed(1)}°C; otherwise hold ${policy.holdLowC.toFixed(1)}–${policy.holdHighC.toFixed(1)}°C; hard envelope 2.0–8.0°C`
        : `hold ${policy.holdLowC.toFixed(1)}–${policy.holdHighC.toFixed(1)}°C; hard envelope 2.0–8.0°C`,
    },
    {
      id: "deferrable",
      when: `hour in [${policy.deferrableStartHour}, ${policy.deferrableEndHour}) AND (grid_available OR shed_disabled)`,
      then: "run sterilization, water pumping, and other deferrable clinic loads",
    },
  ];

  const mqttPayload = {
    site: site.id,
    reserve_soc: policy.batteryReserveSoc,
    emergency_floor: policy.batteryEmergencyFloor,
    gen_start_soc: policy.generatorStartSoc,
    gen_stop_soc: policy.generatorStopSoc,
    precool: policy.precoolEnabled,
    precool_target_c: policy.precoolTargetC,
    envelope_c: [2, 8],
  };

  const homeAssistant = `alias: GridPulse ${site.name}
mode: queued
trigger:
  - platform: time_pattern
    minutes: "/15"
action:
  - variables:
      reserve_soc: ${policy.batteryReserveSoc}
      emergency_floor: ${policy.batteryEmergencyFloor}
      gen_start_soc: ${policy.generatorStartSoc}
      gen_stop_soc: ${policy.generatorStopSoc}
      precool_target_c: ${policy.precoolTargetC}
  - service: gridpulse.apply_policy
    data:
      site: ${site.id}
      policy: ${policy.id}
`;

  const shiftBrief = [
    `GRIDPULSE SHIFT BRIEF — ${site.name}`,
    `${site.locality}, ${site.country}`,
    `Weather source: Open-Meteo fetched ${weather.fetchedAt}`,
    verification.guarantee === "cannot-guarantee"
      ? "Guarantee: required plan held; residual risk disclosed (cannot-guarantee)"
      : `Guarantee: ${verification.guarantee.toUpperCase()}`,
    verification.summary,
    "",
    "Technician actions",
    `1. Keep vaccine cold room between 2.0°C and 8.0°C. Hold band ${policy.holdLowC.toFixed(1)}–${policy.holdHighC.toFixed(1)}°C.`,
    policy.precoolEnabled
      ? `2. Pre-cool toward ${policy.precoolTargetC.toFixed(1)}°C from ${policy.precoolStartHour}:00 to ${policy.precoolEndHour}:00 while solar or grid power is available.`
      : "2. Do not pre-cool beyond the hold band today.",
    `3. While grid is up, keep battery at or above ${(policy.batteryReserveSoc * 100).toFixed(0)}%.`,
    `4. On outage, shed deferrable loads: ${policy.shedDeferrableOnOutage ? "yes" : "no"}. Start generator at ${(policy.generatorStartSoc * 100).toFixed(0)}% SoC.`,
    `5. This policy runs offline. Cellular internet is not required after export.`,
    "",
    "This brief is compiled from a simulated facility model. Confirm local fuel, wiring, and manufacturer limits before applying set-points.",
  ].join("\n");

  return {
    product: "GridPulse",
    version: 1,
    generatedAt: new Date().toISOString(),
    site: {
      id: site.id,
      name: site.name,
      latitude: site.latitude,
      longitude: site.longitude,
      timezone: site.timezone,
    },
    weatherFetchedAt: weather.fetchedAt,
    guarantee: verification.guarantee,
    verificationSummary: verification.summary,
    policy,
    rules,
    mqtt: { topic: `gridpulse/${site.id}/policy`, payload: mqttPayload },
    homeAssistant,
    shiftBrief,
  };
}
