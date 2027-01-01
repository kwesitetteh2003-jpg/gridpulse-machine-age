import { dieselCo2Kg, generatorFuelLitres } from "@/lib/physics/generator";
import { pvPowerKw } from "@/lib/physics/pv";
import { clamp } from "@/lib/physics/rng";
import { cloudFactorAt, doorOpenAt, gridAvailableAt } from "@/lib/physics/scenario";
import {
  compressorElectricalKw,
  nextCompressorState,
  stepColdRoomC,
  type ThermostatState,
} from "@/lib/physics/thermal";
import {
  DT_HOURS,
  STEPS,
  type DispatchPolicy,
  type Scenario,
  type SimResult,
  type SimTotals,
  type SiteSpec,
  type StepResult,
  type WeatherBundle,
} from "@/lib/physics/types";

function deferrableOn(policy: DispatchPolicy, hour: number, gridAvailable: boolean): boolean {
  const scheduled = hour >= policy.deferrableStartHour && hour < policy.deferrableEndHour;
  if (!scheduled) return false;
  if (!gridAvailable && policy.shedDeferrableOnOutage) return false;
  return true;
}

function emptyTotals(): SimTotals {
  return {
    dieselL: 0,
    co2Kg: 0,
    gridKwh: 0,
    pvKwh: 0,
    genKwh: 0,
    batteryThroughputKwh: 0,
    unmetKwh: 0,
    unmetCriticalKwh: 0,
    costUsd: 0,
    minColdC: Number.POSITIVE_INFINITY,
    maxColdC: Number.NEGATIVE_INFINITY,
    minSoc: 1,
    maxSoc: 0,
    coldBreachSteps: 0,
    criticalShedSteps: 0,
    batteryFloorBreaches: 0,
    firstColdBreachLabel: null,
  };
}

export function simulate(
  site: SiteSpec,
  weather: WeatherBundle,
  policy: DispatchPolicy,
  scenario: Scenario,
): SimResult {
  const steps: StepResult[] = [];
  const totals = emptyTotals();
  let soc = clamp(scenario.initialSoc ?? 0.72, site.batteryMinSoc, 1);
  let coldC = scenario.initialColdC ?? site.coldRoom.startTempC;
  let thermostat: ThermostatState = { compressorOn: false };
  let generatorOn = false;
  let dieselL = 0;
  let fuelLeftL = Math.min(site.fuelReserveL, scenario.fuelCapL ?? site.fuelReserveL);

  for (let i = 0; i < STEPS; i += 1) {
    const wx = weather.steps[i] ?? weather.steps[weather.steps.length - 1];
    const gridAvailable = gridAvailableAt(scenario, i);
    const doorOpen = doorOpenAt(scenario, i);
    const ghi = wx.ghiWm2 * cloudFactorAt(scenario, i);
    const pvKw = pvPowerKw(site, ghi, wx.temperatureC);

    const trialCompressor = nextCompressorState(thermostat, coldC, policy, wx.hour, true);
    const compressorGuess = compressorElectricalKw(site, trialCompressor.compressorOn);
    const deferrableWanted = deferrableOn(policy, wx.hour, gridAvailable) ? site.loads.deferrableKw : 0;
    const criticalWanted = site.loads.criticalKw + compressorGuess;
    let demandWanted = criticalWanted + deferrableWanted;

    let remaining = demandWanted;
    const pvUsed = Math.min(pvKw, remaining);
    remaining -= pvUsed;
    let pvSurplus = pvKw - pvUsed;

    let gridKw = 0;
    let batteryKw = 0;
    let generatorKw = 0;
    let unmetKw = 0;
    let deferrableServed = deferrableWanted;

    const energyRoomKwh = Math.max(0, (1 - soc) * site.batteryKwh);
    const maxChargeKw = Math.min(site.batteryMaxChargeKw, energyRoomKwh / (DT_HOURS * site.batteryChargeEff));
    const floor = gridAvailable ? policy.batteryReserveSoc : policy.batteryEmergencyFloor;
    const energyAvailKwh = Math.max(0, (soc - floor) * site.batteryKwh);
    const maxDischargeKw = Math.min(site.batteryMaxDischargeKw, (energyAvailKwh * site.batteryDischargeEff) / DT_HOURS);

    if (gridAvailable) {
      if (remaining > 0) {
        gridKw += remaining;
        remaining = 0;
      }
      if (pvSurplus > 0) {
        const charge = Math.min(pvSurplus, maxChargeKw);
        batteryKw += charge;
        pvSurplus -= charge;
      }
      const shouldCharge =
        policy.chargeFromGrid && soc < policy.batteryReserveSoc - 0.01 && maxChargeKw - batteryKw > 0.05;
      if (shouldCharge) {
        const gridCharge = Math.min(Math.max(0, site.inverterKw - gridKw), Math.max(0, maxChargeKw - batteryKw));
        gridKw += gridCharge;
        batteryKw += gridCharge;
      }
    } else {
      const mustStart =
        policy.generatorOnOutage ||
        remaining > 0.05 ||
        soc <= policy.generatorStartSoc ||
        (coldC >= site.coldRoom.maxC - 0.6 && soc < policy.generatorStopSoc);
      if (fuelLeftL <= 0.05) {
        generatorOn = false;
      } else if (policy.generatorOnOutage) {
        generatorOn = true;
      } else if (generatorOn) {
        if (soc >= policy.generatorStopSoc && remaining <= 0.05 && coldC < site.coldRoom.maxC - 0.8) {
          generatorOn = false;
        }
      } else if (mustStart) {
        generatorOn = true;
      }

      if (generatorOn && policy.generatorOnOutage) {
        const genForLoad = Math.min(site.generatorKw, remaining);
        generatorKw += genForLoad;
        remaining -= genForLoad;
      }

      if (remaining > 0 && maxDischargeKw > 0) {
        const discharge = Math.min(remaining, maxDischargeKw);
        batteryKw -= discharge;
        remaining -= discharge;
      }

      if (!policy.generatorOnOutage && !generatorOn && fuelLeftL > 0.05 && (remaining > 0.05 || soc <= policy.generatorStartSoc)) {
        generatorOn = true;
      }

      if (generatorOn) {
        const genForLoad = Math.min(site.generatorKw, remaining);
        generatorKw += genForLoad;
        remaining -= genForLoad;
        if (policy.chargeBatteryFromGenerator && soc < policy.generatorStopSoc) {
          const headroom = site.generatorKw - generatorKw;
          const charge = Math.min(headroom, Math.max(0, maxChargeKw - Math.max(0, batteryKw)));
          if (charge > 0.05) {
            generatorKw += charge;
            batteryKw += charge;
          }
        }
      }

      if (pvSurplus > 0) {
        const charge = Math.min(pvSurplus, Math.max(0, maxChargeKw - Math.max(0, batteryKw)));
        batteryKw += charge;
        pvSurplus -= charge;
      }
    }

    let dieselStep = generatorFuelLitres(site, generatorKw, DT_HOURS);
    if (dieselStep > fuelLeftL && dieselStep > 0) {
      const fraction = fuelLeftL / dieselStep;
      remaining += generatorKw * (1 - fraction);
      generatorKw *= fraction;
      dieselStep = fuelLeftL;
      generatorOn = false;
    }
    dieselL += dieselStep;
    fuelLeftL = Math.max(0, fuelLeftL - dieselStep);

    if (remaining > 0.01 && deferrableServed > 0) {
      const shed = Math.min(remaining, deferrableServed);
      deferrableServed -= shed;
      remaining -= shed;
      demandWanted -= shed;
    }

    unmetKw = Math.max(0, remaining);
    const unmetCriticalKw = Math.max(0, unmetKw);
    const powered = unmetCriticalKw < 0.05;
    thermostat = nextCompressorState(thermostat, coldC, policy, wx.hour, powered);
    const compressorKw = compressorElectricalKw(site, thermostat.compressorOn && powered);

    if (batteryKw > 0) {
      soc += (batteryKw * site.batteryChargeEff * DT_HOURS) / site.batteryKwh;
    } else if (batteryKw < 0) {
      soc += (batteryKw / site.batteryDischargeEff) * DT_HOURS / site.batteryKwh;
    }
    soc = clamp(soc, 0, 1);

    coldC = stepColdRoomC(site, coldC, wx.temperatureC, thermostat.compressorOn && powered, doorOpen, DT_HOURS);

    const step: StepResult = {
      index: i,
      timeLabel: wx.timeLabel,
      hour: wx.hour,
      gridAvailable,
      ghiWm2: ghi,
      tAmbC: wx.temperatureC,
      pvKw,
      loadCriticalKw: site.loads.criticalKw,
      loadDeferrableKw: deferrableServed,
      compressorKw,
      demandKw: site.loads.criticalKw + deferrableServed + compressorKw,
      batterySoc: soc,
      batteryKw,
      gridKw,
      generatorKw,
      unmetKw,
      unmetCriticalKw,
      coldRoomC: coldC,
      dieselLCumulative: dieselL,
      dieselLStep: dieselStep,
      doorOpen,
      compressorOn: thermostat.compressorOn && powered,
    };
    steps.push(step);

    totals.dieselL += dieselStep;
    totals.gridKwh += gridKw * DT_HOURS;
    totals.pvKwh += pvUsed * DT_HOURS + Math.max(0, batteryKw) * 0;
    totals.pvKwh += Math.max(0, pvKw - pvUsed - pvSurplus) * DT_HOURS;
    totals.genKwh += generatorKw * DT_HOURS;
    totals.batteryThroughputKwh += Math.abs(batteryKw) * DT_HOURS;
    totals.unmetKwh += unmetKw * DT_HOURS;
    totals.unmetCriticalKwh += unmetCriticalKw * DT_HOURS;
    totals.minColdC = Math.min(totals.minColdC, coldC);
    totals.maxColdC = Math.max(totals.maxColdC, coldC);
    totals.minSoc = Math.min(totals.minSoc, soc);
    totals.maxSoc = Math.max(totals.maxSoc, soc);
    if (coldC > site.coldRoom.maxC || coldC < site.coldRoom.minC) {
      totals.coldBreachSteps += 1;
      if (!totals.firstColdBreachLabel) totals.firstColdBreachLabel = wx.timeLabel;
    }
    if (unmetCriticalKw > 0.05) totals.criticalShedSteps += 1;
    if (soc + 1e-6 < policy.batteryEmergencyFloor) totals.batteryFloorBreaches += 1;
  }

  totals.co2Kg = dieselCo2Kg(site, totals.dieselL);
  totals.costUsd = totals.dieselL * site.dieselPriceUsdPerL + totals.gridKwh * site.gridPriceUsdPerKwh;
  totals.pvKwh = steps.reduce((sum, step) => sum + step.pvKw * DT_HOURS, 0);

  return { policy, scenario, steps, totals };
}

export function summarizeWeather(weather: WeatherBundle) {
  const ghi = weather.steps.map((step) => step.ghiWm2);
  const temps = weather.steps.map((step) => step.temperatureC);
  const peakGhi = Math.max(...ghi);
  const peakHour = weather.steps[ghi.indexOf(peakGhi)]?.timeLabel ?? "12:00";
  const afternoon = weather.steps.filter((step) => step.hour >= 13 && step.hour < 17);
  const afternoonGhi = afternoon.reduce((sum, step) => sum + step.ghiWm2, 0) / Math.max(1, afternoon.length);
  const dailyInsolationKwhM2 = ghi.reduce((sum, value) => sum + (value * DT_HOURS) / 1000, 0);
  return {
    peakGhiWm2: peakGhi,
    peakHour,
    afternoonMeanGhiWm2: afternoonGhi,
    minTempC: Math.min(...temps),
    maxTempC: Math.max(...temps),
    meanCloudPct: weather.steps.reduce((sum, step) => sum + step.cloudCoverPct, 0) / weather.steps.length,
    dailyInsolationKwhM2,
    precipMm: weather.steps.reduce((sum, step) => sum + step.precipMm, 0) * DT_HOURS,
  };
}
