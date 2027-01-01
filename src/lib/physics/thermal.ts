import { clamp } from "@/lib/physics/rng";
import type { DispatchPolicy, SiteSpec } from "@/lib/physics/types";

export type ThermostatState = {
  compressorOn: boolean;
};

export function coolingSetpoints(policy: DispatchPolicy, hour: number): { low: number; high: number; target: number } {
  const inPrecool =
    policy.precoolEnabled && hour >= policy.precoolStartHour && hour < policy.precoolEndHour;
  if (inPrecool) {
    const target = clamp(policy.precoolTargetC, 2.4, 4.2);
    return { low: Math.max(2.3, target - 0.25), high: target + 0.2, target };
  }
  return {
    low: policy.holdLowC,
    high: policy.holdHighC,
    target: (policy.holdLowC + policy.holdHighC) / 2,
  };
}

export function nextCompressorState(
  state: ThermostatState,
  coldC: number,
  policy: DispatchPolicy,
  hour: number,
  powered: boolean,
): ThermostatState {
  if (!powered) return { compressorOn: false };
  const { low, high } = coolingSetpoints(policy, hour);
  if (coldC >= high) return { compressorOn: true };
  if (coldC <= low) return { compressorOn: false };
  return state;
}

export function compressorElectricalKw(site: SiteSpec, on: boolean): number {
  return on ? site.coldRoom.compressorKw : site.coldRoom.standbyKw;
}

export function stepColdRoomC(
  site: SiteSpec,
  coldC: number,
  ambientC: number,
  compressorOn: boolean,
  doorOpen: boolean,
  dtHours: number,
): number {
  const gainKw = (ambientC - coldC) / site.coldRoom.thermalResistanceCPerKw + (doorOpen ? site.coldRoom.doorHeatKw : 0);
  const coolKw = compressorOn ? site.coldRoom.compressorKw * site.coldRoom.cop : 0;
  const next = coldC + (dtHours * (gainKw - coolKw)) / site.coldRoom.thermalCapacityKwhPerC;
  return next;
}
