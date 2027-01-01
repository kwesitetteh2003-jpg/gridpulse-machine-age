import type { SiteSpec } from "@/lib/physics/types";

export function generatorFuelLitres(site: SiteSpec, generatorKw: number, dtHours: number): number {
  if (generatorKw <= 0.05) return 0;
  const load = Math.min(site.generatorKw, generatorKw);
  return (site.generatorIdleLph + site.generatorSlopeLPerKwh * load) * dtHours;
}

export function dieselCo2Kg(site: SiteSpec, litres: number): number {
  return litres * site.dieselKgCo2PerL;
}
