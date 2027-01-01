"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type FleetPayload = {
  note: string;
  sites: Array<{
    site: { id: string; name: string; locality: string; country: string };
    liveWeather: { peakGhiWm2: number; maxTempC: number; dailyInsolationKwhM2: number };
    fetchedAt: string;
    comparison: Array<{ controller: string; dieselL: number; coldBreachSteps: number; verified: boolean; maxColdC: number }>;
    gridpulse: { dieselL: number; maxColdC: number; verified: boolean };
  }>;
};

export default function FleetPage() {
  const [data, setData] = useState<FleetPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/fleet")
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error || "Fleet failed");
        setData(json);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Fleet failed"));
  }, []);

  return (
    <main className="shell" style={{ paddingBottom: 40 }}>
      <section style={{ padding: "18px 4px" }}>
        <div className="kicker">Multi-site view</div>
        <h1 style={{ fontFamily: "var(--font-fraunces)", fontSize: "clamp(32px, 5vw, 52px)", margin: "8px 0" }}>
          One planner, many unreliable feeders.
        </h1>
        <p style={{ color: "var(--muted)", maxWidth: 720 }}>
          Each card uses live Open-Meteo weather for that coordinate and a simulated clinic model. Fleet scoring uses the
          deterministic planner so this page does not spend LLM quota.
        </p>
      </section>
      {error ? <div className="panel" style={{ padding: 16 }}>{error}</div> : null}
      {!data && !error ? <div className="panel" style={{ padding: 16 }}>Refreshing live weather for every site…</div> : null}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
        {data?.sites.map((row) => {
          const naive = row.comparison.find((item) => item.controller === "naive");
          return (
            <article key={row.site.id} className="panel" style={{ padding: 16 }}>
              <div className="kicker">{row.site.country}</div>
              <h2 style={{ fontFamily: "var(--font-fraunces)", margin: "6px 0" }}>{row.site.name}</h2>
              <p style={{ color: "var(--muted)", marginTop: 0 }}>{row.site.locality}</p>
              <div className="mono" style={{ fontSize: 13, display: "grid", gap: 4 }}>
                <div>Peak GHI {row.liveWeather.peakGhiWm2.toFixed(0)} W/m²</div>
                <div>Ambient high {row.liveWeather.maxTempC.toFixed(1)}°C</div>
                <div>GridPulse diesel {row.gridpulse.dieselL.toFixed(2)} L</div>
                <div>Naive diesel {naive?.dieselL.toFixed(2) ?? "—"} L</div>
                <div>Cold max {row.gridpulse.maxColdC.toFixed(2)}°C</div>
                <div>{row.gridpulse.verified ? "Primary scenario safe" : "Primary scenario unsafe"}</div>
              </div>
              <Link href={`/?site=${row.site.id}`} className="badge" style={{ marginTop: 12, textDecoration: "none" }}>
                Open in control room
              </Link>
            </article>
          );
        })}
      </section>
    </main>
  );
}
