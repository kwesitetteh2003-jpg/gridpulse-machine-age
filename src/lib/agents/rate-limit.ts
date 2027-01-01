type Bucket = {
  minute: number[];
  day: number[];
};

const buckets = new Map<string, Bucket>();

const PER_MINUTE = 8;
const PER_DAY = 80;

function prune(bucket: Bucket, now: number) {
  bucket.minute = bucket.minute.filter((stamp) => now - stamp < 60_000);
  bucket.day = bucket.day.filter((stamp) => now - stamp < 86_400_000);
}

export function checkRateLimit(key = "llm"): { ok: boolean; retryAfterSec: number; remainingDay: number } {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { minute: [], day: [] };
  prune(bucket, now);
  buckets.set(key, bucket);
  if (bucket.minute.length >= PER_MINUTE) {
    return { ok: false, retryAfterSec: Math.ceil((60_000 - (now - bucket.minute[0])) / 1000), remainingDay: PER_DAY - bucket.day.length };
  }
  if (bucket.day.length >= PER_DAY) {
    return { ok: false, retryAfterSec: 3600, remainingDay: 0 };
  }
  return { ok: true, retryAfterSec: 0, remainingDay: PER_DAY - bucket.day.length };
}

export function recordLlmCall(key = "llm") {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { minute: [], day: [] };
  prune(bucket, now);
  bucket.minute.push(now);
  bucket.day.push(now);
  buckets.set(key, bucket);
}

export function rateLimitSnapshot() {
  const status = checkRateLimit();
  return {
    perMinuteCap: PER_MINUTE,
    perDayCap: PER_DAY,
    remainingDay: status.remainingDay,
    allowed: status.ok,
  };
}
