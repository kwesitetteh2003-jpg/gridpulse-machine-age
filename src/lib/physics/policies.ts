import type { DispatchPolicy, SiteSpec } from "@/lib/physics/types";

export function naivePolicy(site: SiteSpec): DispatchPolicy {
  return {
    id: "naive",
    name: "Naive inverter UPS",
    source: "naive",
    batteryReserveSoc: 0.95,
    batteryEmergencyFloor: site.batteryMinSoc,
    generatorStartSoc: 0.97,
    generatorStopSoc: 0.995,
    precoolEnabled: false,
    precoolStartHour: 11,
    precoolEndHour: 14,
    precoolTargetC: 3.4,
    holdLowC: 3.6,
    holdHighC: 5.8,
    deferrableStartHour: site.loads.defaultDeferrableStartHour,
    deferrableEndHour: site.loads.defaultDeferrableEndHour,
    shedDeferrableOnOutage: false,
    chargeFromGrid: true,
    chargeBatteryFromGenerator: false,
    generatorOnOutage: true,
    rationale:
      "Treats the battery as a short UPS and starts the diesel generator as soon as the grid fails, without pre-cooling or load shifting.",
  };
}

export function ruleBasedPolicy(site: SiteSpec): DispatchPolicy {
  return {
    id: "rule-based",
    name: "Rule-based hybrid",
    source: "rule-based",
    batteryReserveSoc: 0.82,
    batteryEmergencyFloor: Math.max(site.batteryMinSoc, 0.18),
    generatorStartSoc: 0.3,
    generatorStopSoc: 0.55,
    precoolEnabled: false,
    precoolStartHour: 11,
    precoolEndHour: 14,
    precoolTargetC: 3.4,
    holdLowC: 3.5,
    holdHighC: 5.6,
    deferrableStartHour: site.loads.defaultDeferrableStartHour,
    deferrableEndHour: site.loads.defaultDeferrableEndHour,
    shedDeferrableOnOutage: true,
    chargeFromGrid: true,
    chargeBatteryFromGenerator: false,
    generatorOnOutage: false,
    rationale:
      "Keeps at least 82% battery while the grid is up, sheds sterilizers and pumps during an outage, and starts the generator at 30% state of charge.",
  };
}

export function clampPolicy(site: SiteSpec, policy: DispatchPolicy): DispatchPolicy {
  const floor = Math.max(site.batteryMinSoc, Math.min(0.35, policy.batteryEmergencyFloor));
  const reserve = Math.min(0.9, Math.max(floor + 0.05, policy.batteryReserveSoc));
  const genStart = Math.min(0.7, Math.max(floor, policy.generatorStartSoc));
  const genStop = Math.min(0.95, Math.max(genStart + 0.08, policy.generatorStopSoc));
  return {
    ...policy,
    batteryEmergencyFloor: floor,
    batteryReserveSoc: reserve,
    generatorStartSoc: genStart,
    generatorStopSoc: genStop,
    precoolTargetC: Math.min(4.2, Math.max(2.5, policy.precoolTargetC)),
    holdLowC: Math.min(4.5, Math.max(2.8, policy.holdLowC)),
    holdHighC: Math.min(6.8, Math.max(policy.holdLowC + 0.6, policy.holdHighC)),
    precoolStartHour: Math.min(16, Math.max(8, policy.precoolStartHour)),
    precoolEndHour: Math.min(17, Math.max(policy.precoolStartHour + 1, policy.precoolEndHour)),
    deferrableStartHour: Math.min(16, Math.max(6, policy.deferrableStartHour)),
    deferrableEndHour: Math.min(18, Math.max(policy.deferrableStartHour + 1, policy.deferrableEndHour)),
  };
}
