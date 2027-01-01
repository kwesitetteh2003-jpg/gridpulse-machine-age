import type { SiteSpec } from "@/lib/physics/types";

const SYSTEM_DERATE = 0.82;
const TEMP_COEFF = 0.004;

export function pvPowerKw(site: SiteSpec, ghiWm2: number, ambientC: number): number {
  if (ghiWm2 <= 0) return 0;
  const cellC = ambientC + 0.03 * ghiWm2;
  const tempFactor = Math.max(0.7, 1 - TEMP_COEFF * (cellC - 25));
  const raw = site.pvKwp * (ghiWm2 / 1000) * SYSTEM_DERATE * tempFactor;
  return Math.max(0, Math.min(site.inverterKw, raw));
}
