import { STEPS, type WeatherHour, type WeatherStep } from "@/lib/physics/types";

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function interpolateHoursToSteps(hours: WeatherHour[]): WeatherStep[] {
  if (hours.length < 2) {
    throw new Error("Need at least two hourly weather samples to build a 24-hour horizon.");
  }
  const steps: WeatherStep[] = [];
  const startHour = Number((hours[0].time.split("T")[1] ?? "00:00").slice(0, 2));
  const startMinute = Number((hours[0].time.split("T")[1] ?? "00:00").slice(3, 5));
  for (let i = 0; i < STEPS; i += 1) {
    const hourIndex = Math.floor(i / 4);
    const frac = (i % 4) / 4;
    const a = hours[Math.min(hourIndex, hours.length - 1)];
    const b = hours[Math.min(hourIndex + 1, hours.length - 1)];
    const totalMinutes = startHour * 60 + startMinute + i * 15;
    const clockHour = Math.floor(totalMinutes / 60) % 24;
    const clockMinute = totalMinutes % 60;
    const hour = clockHour + clockMinute / 60;
    steps.push({
      index: i,
      hour,
      timeIso: a.time,
      timeLabel: `${String(clockHour).padStart(2, "0")}:${String(clockMinute).padStart(2, "0")}`,
      temperatureC: lerp(a.temperatureC, b.temperatureC, frac),
      humidityPct: lerp(a.humidityPct, b.humidityPct, frac),
      cloudCoverPct: lerp(a.cloudCoverPct, b.cloudCoverPct, frac),
      ghiWm2: Math.max(0, lerp(a.ghiWm2, b.ghiWm2, frac)),
      windKmh: lerp(a.windKmh, b.windKmh, frac),
      precipMm: lerp(a.precipMm, b.precipMm, frac),
    });
  }
  return steps;
}

export function stepIndexForLocalHour(steps: WeatherStep[], hour: number): number {
  const target = ((hour % 24) + 24) % 24;
  let best = 0;
  let bestDiff = 99;
  steps.forEach((step, index) => {
    const diff = Math.min(Math.abs(step.hour - target), 24 - Math.abs(step.hour - target));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = index;
    }
  });
  return best;
}

export function next24Hours(hours: WeatherHour[], now = new Date(), timezone: string): WeatherHour[] {
  if (hours.length === 0) return [];
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const localStamp = `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:00`;
  let start = hours.findIndex((hour) => hour.time >= localStamp);
  if (start < 0) start = 0;
  const slice = hours.slice(start, start + 25);
  if (slice.length >= 25) return slice;
  return hours.slice(0, 25);
}
