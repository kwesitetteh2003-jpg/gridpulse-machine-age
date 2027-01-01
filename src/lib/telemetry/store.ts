export type TelemetrySample = {
  siteId: string;
  at: string;
  coldRoomC?: number;
  batterySoc?: number;
  gridAvailable?: boolean;
  loadKw?: number;
  source: "json" | "csv";
};

const samples: TelemetrySample[] = [];
const MAX = 500;

export function ingestTelemetry(batch: TelemetrySample[]): TelemetrySample[] {
  for (const sample of batch) {
    samples.push(sample);
  }
  if (samples.length > MAX) samples.splice(0, samples.length - MAX);
  return batch;
}

export function listTelemetry(siteId?: string): TelemetrySample[] {
  return siteId ? samples.filter((sample) => sample.siteId === siteId) : [...samples];
}

export function parseTelemetryCsv(csv: string): TelemetrySample[] {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split(",").map((cell) => cell.trim());
  const idx = (name: string) => header.indexOf(name);
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    const num = (name: string) => {
      const i = idx(name);
      if (i < 0 || cells[i] === "") return undefined;
      const value = Number(cells[i]);
      return Number.isFinite(value) ? value : undefined;
    };
    const bool = (name: string) => {
      const i = idx(name);
      if (i < 0) return undefined;
      return ["1", "true", "yes", "up"].includes(cells[i].toLowerCase());
    };
    return {
      siteId: cells[idx("siteId")] || cells[idx("site")] || "unknown",
      at: cells[idx("at")] || cells[idx("time")] || new Date().toISOString(),
      coldRoomC: num("coldRoomC"),
      batterySoc: num("batterySoc"),
      gridAvailable: bool("gridAvailable"),
      loadKw: num("loadKw"),
      source: "csv" as const,
    };
  });
}
