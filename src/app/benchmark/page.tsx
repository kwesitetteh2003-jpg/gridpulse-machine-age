"use client";

import { useEffect, useState } from "react";

type City = {
  siteId: string;
  name: string;
  country: string;
  weatherFetchedAt: string;
  scenarios: number;
  dieselReductionVsNaive: number;
  co2ReductionVsNaive: number;
  controllers: Record<string, { breachRate: number; meanDieselL: number; meanCo2Kg: number; meanMaxColdC: number }>;
};

type Published = {
  generatedAt: string;
  totalScenarios: number;
  planner: string;
  cities: City[];
};

export default function BenchmarkPage() {
  const [published, setPublished] = useState<Published | null>(null);
  const [live, setLive] = useState<City | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    fetch("/api/benchmark")
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error || "No published benchmark");
        setPublished(json);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Benchmark unavailable"));
  }, []);

  async function runLive() {
    setRunning(true);
    setError(null);
    try {
      const response = await fetch("/api/benchmark?live=1&site=kasoa&n=20");
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Live benchmark failed");
      setLive(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live benchmark failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="shell" style={{ paddingBottom: 40 }}>
      <section style={{ padding: "18px 4px" }}>
        <div className="kicker">Measured, not illustrated</div>
        <h1 style={{ fontFamily: "var(--font-fraunces)", fontSize: "clamp(32px, 5vw, 52px)", margin: "8px 0" }}>
          Benchmark arena
        </h1>
        <p style={{ color: "var(--muted)", maxWidth: 740 }}>
          Published numbers come from <span className="mono">npm run benchmark</span> on live Open-Meteo weather. Interactive
          reruns use the same physics engine. The LLM is not used here, to protect free-tier quota.
        </p>
        <button className="btn btn-copper" onClick={() => void runLive()} disabled={running}>
          {running ? "Running live Monte Carlo…" : "Run 20 live scenarios for Kasoa"}
        </button>
      </section>
      {error ? <div className="panel" style={{ padding: 16, marginBottom: 12 }}>{error}</div> : null}
      {live ? (
        <section className="panel" style={{ padding: 16, marginBottom: 16 }}>
          <div className="kicker">Live rerun · {live.name}</div>
          <p>
            GridPulse breach rate {(live.controllers.gridpulse.breachRate * 100).toFixed(1)}% · mean diesel{" "}
            {live.controllers.gridpulse.meanDieselL.toFixed(2)} L · diesel reduction vs naive{" "}
            {(live.dieselReductionVsNaive * 100).toFixed(1)}%
          </p>
        </section>
      ) : null}
      {published ? (
        <section className="panel" style={{ padding: 16, overflowX: "auto" }}>
          <div className="kicker">Published run · {new Date(published.generatedAt).toLocaleString()}</div>
          <p style={{ color: "var(--muted)" }}>
            {published.totalScenarios} scenarios. {published.planner}
          </p>
          <div className="desktop-table">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                  <th>City</th>
                  <th>Naive diesel</th>
                  <th>GridPulse diesel</th>
                  <th>Diesel cut</th>
                  <th>Naive breach</th>
                  <th>GridPulse breach</th>
                </tr>
              </thead>
              <tbody>
                {published.cities.map((city) => (
                  <tr key={city.siteId} style={{ borderTop: "1px solid var(--line)" }}>
                    <td>
                      {city.name}
                      <div style={{ color: "var(--muted)", fontSize: 12 }}>{city.country}</div>
                    </td>
                    <td className="mono">{city.controllers.naive.meanDieselL.toFixed(2)} L</td>
                    <td className="mono">{city.controllers.gridpulse.meanDieselL.toFixed(2)} L</td>
                    <td className="mono">{(city.dieselReductionVsNaive * 100).toFixed(1)}%</td>
                    <td className="mono">{(city.controllers.naive.breachRate * 100).toFixed(1)}%</td>
                    <td className="mono">{(city.controllers.gridpulse.breachRate * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mobile-cards" style={{ marginTop: 12 }}>
            {published.cities.map((city) => (
              <article key={city.siteId} style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 12 }}>
                <strong>{city.name}</strong>
                <div style={{ color: "var(--muted)", fontSize: 13 }}>{city.country}</div>
                <div className="mono" style={{ marginTop: 6, fontSize: 13, display: "grid", gap: 4 }}>
                  <div>Naive {city.controllers.naive.meanDieselL.toFixed(2)} L</div>
                  <div>GridPulse {city.controllers.gridpulse.meanDieselL.toFixed(2)} L</div>
                  <div>Diesel cut {(city.dieselReductionVsNaive * 100).toFixed(1)}%</div>
                  <div>
                    Breach naive {(city.controllers.naive.breachRate * 100).toFixed(1)}% · GridPulse{" "}
                    {(city.controllers.gridpulse.breachRate * 100).toFixed(1)}%
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
