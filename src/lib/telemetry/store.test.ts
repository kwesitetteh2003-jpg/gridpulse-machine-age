import { describe, expect, it } from "vitest";
import { parseTelemetryCsv } from "@/lib/telemetry/store";

describe("telemetry csv", () => {
  it("parses clinic samples", () => {
    const rows = parseTelemetryCsv("siteId,at,coldRoomC,batterySoc,gridAvailable,loadKw\nkasoa,2027-01-01T18:00:00Z,4.6,0.71,false,1.8\n");
    expect(rows).toHaveLength(1);
    expect(rows[0].coldRoomC).toBe(4.6);
    expect(rows[0].gridAvailable).toBe(false);
  });
});
