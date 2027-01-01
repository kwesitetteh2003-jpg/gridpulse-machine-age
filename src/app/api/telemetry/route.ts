import { NextRequest, NextResponse } from "next/server";
import { ingestTelemetry, listTelemetry, parseTelemetryCsv, type TelemetrySample } from "@/lib/telemetry/store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const siteId = request.nextUrl.searchParams.get("site") ?? undefined;
  return NextResponse.json({
    simulatedFacilityNote: "Telemetry is optional field input. GridPulse does not claim a live clinic SCADA connection.",
    samples: listTelemetry(siteId),
  });
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") || "";
  try {
    if (contentType.includes("text/csv") || contentType.includes("text/plain")) {
      const csv = await request.text();
      const parsed = parseTelemetryCsv(csv);
      ingestTelemetry(parsed);
      return NextResponse.json({ accepted: parsed.length, samples: parsed });
    }
    const body = (await request.json()) as TelemetrySample | TelemetrySample[] | { csv?: string };
    if (!Array.isArray(body) && body && typeof body === "object" && "csv" in body && typeof body.csv === "string") {
      const parsed = parseTelemetryCsv(body.csv);
      ingestTelemetry(parsed);
      return NextResponse.json({ accepted: parsed.length, samples: parsed });
    }
    const raw = (Array.isArray(body) ? body : [body]) as TelemetrySample[];
    const batch = raw.map((sample) => ({
      ...sample,
      source: "json" as const,
      at: sample.at || new Date().toISOString(),
    }));
    ingestTelemetry(batch);
    return NextResponse.json({ accepted: batch.length, samples: batch });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Telemetry ingest failed." },
      { status: 400 },
    );
  }
}
