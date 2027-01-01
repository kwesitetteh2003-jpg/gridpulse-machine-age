"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ColdDial } from "@/components/ColdDial";
import { PowerCanvas } from "@/components/PowerCanvas";
import { ColdChart, PowerChart, SocChart } from "@/components/charts";
import type { DispatchResponse } from "@/lib/agents/orchestrator";
import type { ComparisonRow, SimResult, SiteSpec, WeatherBundle } from "@/lib/physics/types";
import { SITES } from "@/lib/sites";

type PreviewPayload = {
  site: SiteSpec;
  weather: WeatherBundle;
  scenario: { name: string };
  naive: SimResult;
  ruleBased: SimResult;
  weatherSummary: {
    peakGhiWm2: number;
    peakHour: string;
    minTempC: number;
    maxTempC: number;
    dailyInsolationKwhM2: number;
    afternoonMeanGhiWm2: number;
  };
};

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ControlRoomInner() {
  const searchParams = useSearchParams();
  const [siteId, setSiteId] = useState(searchParams.get("site") || "kasoa");
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [dispatch, setDispatch] = useState<DispatchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [injectOutage, setInjectOutage] = useState(true);
  const [injectCloud, setInjectCloud] = useState(false);
  const [outageStart, setOutageStart] = useState(17);
  const [outageDuration, setOutageDuration] = useState(6);
  const [controller, setController] = useState<"naive" | "rule-based" | "gridpulse">("naive");
  const [llmInfo, setLlmInfo] = useState<{ llmConfigured: boolean; model: string } | null>(null);

  async function loadPreview(nextSite = siteId, fresh = false) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        site: nextSite,
        outage: injectOutage ? "1" : "0",
        cloud: injectCloud ? "1" : "0",
        start: String(outageStart),
        duration: String(outageDuration),
        fresh: fresh ? "1" : "0",
      });
      const response = await fetch(`/api/preview?${params.toString()}`);
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Preview failed");
      setPreview(json);
      setDispatch(null);
      setController("naive");
      setCursor(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load live weather.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPreview(siteId);
    fetch("/api/dispatch")
      .then((response) => response.json())
      .then(setLlmInfo)
      .catch(() => setLlmInfo({ llmConfigured: false, model: "unconfigured" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, injectOutage, injectCloud, outageStart, outageDuration]);

  const activeSim: SimResult | null = useMemo(() => {
    if (controller === "gridpulse" && dispatch) return dispatch.simulation;
    if (controller === "rule-based") return dispatch?.ruleBased ?? preview?.ruleBased ?? null;
    return dispatch?.naive ?? preview?.naive ?? null;
  }, [controller, dispatch, preview]);

  const step = activeSim?.steps[cursor] ?? null;
  const comparison: ComparisonRow[] | null = dispatch?.comparison ?? null;

  async function runAgents() {
    setRunning(true);
    setError(null);
    try {
      const response = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId,
          injectOutage,
          outageStartHour: outageStart,
          outageDurationHours: outageDuration,
          injectCloud,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Dispatch failed");
      setDispatch(json);
      setController("gridpulse");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="shell" style={{ paddingBottom: 40 }}>
      <section style={{ padding: "18px 4px 22px" }}>
        <div className="kicker">MACHINE AGE entry · live weather, simulated clinic</div>
        <h1
          style={{
            fontFamily: "var(--font-fraunces)",
            fontSize: "clamp(34px, 6vw, 64px)",
            lineHeight: 0.95,
            margin: "10px 0 12px",
            letterSpacing: "-0.04em",
          }}
        >
          Keep the vaccines cold
          <br />
          when the grid goes dark.
        </h1>
        <p style={{ maxWidth: 720, color: "var(--muted)", fontSize: 18, lineHeight: 1.5 }}>
          GridPulse pulls live solar and weather for a clinic site, simulates the cold room and hybrid power plant, asks
          AI agents for a candidate plan, then lets a physics selector and deterministic verifier keep only a plan that is
          safe and no worse than the rule-based baseline.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <span className="badge badge-live">
            <span className="live-dot" /> Live Open-Meteo
          </span>
          <span className="badge badge-sim">Simulated facility physics</span>
          <span className="badge">{llmInfo?.llmConfigured ? `LLM ready · ${llmInfo.model}` : "LLM key not connected · fallback labeled"}</span>
        </div>
      </section>

      <section className="panel" style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <label>
            <div className="kicker">Site</div>
            <select
              value={siteId}
              onChange={(event) => setSiteId(event.target.value)}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 12, background: "#0c1a20", color: "white", border: "1px solid var(--line)" }}
            >
              {SITES.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name} · {site.country}
                </option>
              ))}
            </select>
          </label>
          <label>
            <div className="kicker">Blackout start {String(outageStart).padStart(2, "0")}:00</div>
            <input type="range" min={0} max={22} value={outageStart} onChange={(event) => setOutageStart(Number(event.target.value))} />
          </label>
          <label>
            <div className="kicker">Blackout length {outageDuration} h</div>
            <input type="range" min={1} max={12} value={outageDuration} onChange={(event) => setOutageDuration(Number(event.target.value))} />
          </label>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <button className="btn btn-ghost" onClick={() => setInjectOutage((value) => !value)}>
            {injectOutage ? "Blackout armed" : "Inject surprise outage"}
          </button>
          <button className="btn btn-ghost" onClick={() => setInjectCloud((value) => !value)}>
            {injectCloud ? "Cloud drop armed" : "Inject cloud drop"}
          </button>
          <button className="btn btn-ghost" onClick={() => void loadPreview(siteId, true)}>
            Refresh live weather
          </button>
          <button className="btn btn-copper" onClick={() => void runAgents()} disabled={running || loading}>
            {running ? "Agents running…" : "Run autonomous dispatch"}
          </button>
        </div>
      </section>

      {error ? (
        <div className="panel" style={{ padding: 16, marginBottom: 16, color: "#ffd0c4" }}>
          {error}
        </div>
      ) : null}

      {loading || !preview ? (
        <div className="panel" style={{ padding: 24 }}>
          Pulling live irradiance and simulating the clinic…
        </div>
      ) : (
        <>
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 16 }}>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Live weather · {preview.site.locality}</div>
              <h2 style={{ fontFamily: "var(--font-fraunces)", margin: "8px 0" }}>{preview.site.name}</h2>
              <p style={{ color: "var(--muted)", marginTop: 0 }}>{preview.site.clinicProfile}</p>
              <div className="mono" style={{ display: "grid", gap: 6, fontSize: 13 }}>
                <div>Peak GHI {preview.weatherSummary.peakGhiWm2.toFixed(0)} W/m² at {preview.weatherSummary.peakHour}</div>
                <div>
                  Ambient {preview.weatherSummary.minTempC.toFixed(1)}–{preview.weatherSummary.maxTempC.toFixed(1)}°C
                </div>
                <div>Insolation {preview.weatherSummary.dailyInsolationKwhM2.toFixed(2)} kWh/m²</div>
                <div>Fetched {new Date(preview.weather.fetchedAt).toLocaleString()}</div>
              </div>
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Simulated cold room</div>
              <ColdDial tempC={step?.coldRoomC ?? preview.site.coldRoom.startTempC} />
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Now showing</div>
              <h2 style={{ fontFamily: "var(--font-fraunces)", margin: "8px 0" }}>
                {controller === "gridpulse" ? "GridPulse plan" : controller === "rule-based" ? "Rule-based hybrid" : "Naive inverter UPS"}
              </h2>
              <p style={{ color: "var(--muted)" }}>{preview.scenario.name}</p>
              {dispatch ? (
                <div
                  className={`badge ${
                    dispatch.verification.guarantee === "verified"
                      ? "badge-live"
                      : dispatch.verification.guarantee === "cannot-guarantee"
                        ? "badge-sim"
                        : "badge-warn"
                  }`}
                >
                  {dispatch.verification.guarantee === "cannot-guarantee"
                    ? "Verifier: required plan held · residual risk disclosed"
                    : `Verifier: ${dispatch.verification.guarantee}`}
                </div>
              ) : (
                <div className="badge badge-sim">Baseline preview · run agents for a verified plan</div>
              )}
              {dispatch?.mode === "fallback" || dispatch?.fallbackReason ? (
                <p className="badge badge-warn" style={{ marginTop: 10 }}>
                  FALLBACK: {dispatch.fallbackReason || "Deterministic planner used instead of live LLM agents."}
                </p>
              ) : null}
              {dispatch?.mode === "cached-llm" ? <p className="badge">Cached LLM result</p> : null}
            </div>
          </section>

          <section className="panel" style={{ padding: 16, marginBottom: 16 }}>
            <div className="kicker">Power topology · simulated flows on live weather</div>
            <PowerCanvas step={step} />
            <label>
              <div className="kicker">Timeline {step?.timeLabel ?? "00:00"}</div>
              <input
                type="range"
                min={0}
                max={(activeSim?.steps.length ?? 1) - 1}
                value={cursor}
                onChange={(event) => setCursor(Number(event.target.value))}
              />
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              {(["naive", "rule-based", "gridpulse"] as const).map((id) => (
                <button
                  key={id}
                  className="btn btn-ghost"
                  disabled={id === "gridpulse" && !dispatch}
                  onClick={() => setController(id)}
                  style={{ borderColor: controller === id ? "var(--copper)" : undefined }}
                >
                  {id}
                </button>
              ))}
            </div>
          </section>

          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 16 }}>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Cold room · 2–8°C band</div>
              {activeSim ? <ColdChart steps={activeSim.steps} cursor={cursor} /> : null}
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">PV gold · grid copper · diesel ember · demand cyan</div>
              {activeSim ? <PowerChart steps={activeSim.steps} cursor={cursor} /> : null}
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Battery state of charge</div>
              {activeSim ? <SocChart steps={activeSim.steps} cursor={cursor} /> : null}
            </div>
          </section>

          {comparison ? (
            <section className="panel" style={{ padding: 16, marginBottom: 16 }}>
              <div className="kicker">Same live weather, same scenario, three controllers</div>
              {dispatch?.selection ? (
                <p style={{ color: "var(--muted)", marginTop: 10 }}>{dispatch.selection.summary}</p>
              ) : null}
              <div className="desktop-table" style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10, fontSize: 14 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                      <th>Controller</th>
                      <th>Diesel L</th>
                      <th>CO₂ kg</th>
                      <th>Cold min/max</th>
                      <th>Breach steps</th>
                      <th>Safe?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.map((row) => (
                      <tr key={row.controller} style={{ borderTop: "1px solid var(--line)" }}>
                        <td>{row.label}</td>
                        <td className="mono">{row.dieselL.toFixed(2)}</td>
                        <td className="mono">{row.co2Kg.toFixed(2)}</td>
                        <td className="mono">
                          {row.minColdC.toFixed(2)} / {row.maxColdC.toFixed(2)}
                        </td>
                        <td className="mono">{row.coldBreachSteps}</td>
                        <td>{row.verified ? "yes" : "no"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {dispatch?.selection?.candidates?.length ? (
                <div className="desktop-table" style={{ overflowX: "auto", marginTop: 16 }}>
                  <div className="kicker">Candidate set scored by the physics selector</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10, fontSize: 14 }}>
                    <thead>
                      <tr style={{ textAlign: "left", color: "var(--muted)" }}>
                        <th>Candidate</th>
                        <th>Diesel L</th>
                        <th>Primary breaches</th>
                        <th>Required breaches</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dispatch.selection.candidates.map((row) => (
                        <tr key={row.label} style={{ borderTop: "1px solid var(--line)" }}>
                          <td>{row.label}{row.label === dispatch.selection.winnerLabel ? " · shipped" : ""}</td>
                          <td className="mono">{row.dieselL.toFixed(2)}</td>
                          <td className="mono">{row.breaches}</td>
                          <td className="mono">{row.requiredBreaches}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <div className="mobile-cards" style={{ marginTop: 12 }}>
                {comparison.map((row) => (
                  <article key={row.controller} style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 12 }}>
                    <strong>{row.label}</strong>
                    <div className="mono" style={{ marginTop: 6, fontSize: 13, display: "grid", gap: 4 }}>
                      <div>Diesel {row.dieselL.toFixed(2)} L · CO₂ {row.co2Kg.toFixed(2)} kg</div>
                      <div>
                        Cold {row.minColdC.toFixed(2)}–{row.maxColdC.toFixed(2)}°C · breaches {row.coldBreachSteps}
                      </div>
                      <div>{row.verified ? "Safe on this scenario" : "Unsafe on this scenario"}</div>
                    </div>
                  </article>
                ))}
              </div>
              {dispatch?.selection?.candidates?.length ? (
                <div className="mobile-cards" style={{ marginTop: 12 }}>
                  {dispatch.selection.candidates.map((row) => (
                    <article key={row.label} style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 12 }}>
                      <strong>
                        {row.label}
                        {row.label === dispatch.selection.winnerLabel ? " · shipped" : ""}
                      </strong>
                      <div className="mono" style={{ marginTop: 6, fontSize: 13 }}>
                        Diesel {row.dieselL.toFixed(2)} L · primary breaches {row.breaches} · required breaches {row.requiredBreaches}
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Agent trace</div>
              <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
                {(dispatch?.trace ?? [
                  {
                    id: "idle",
                    title: "Waiting for autonomous dispatch",
                    detail: "Baselines are already simulated. Run the agents to propose, stress-test, and verify a plan.",
                    status: "info",
                  },
                ]).map((event) => (
                  <article key={event.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                    <strong>{event.title}</strong>
                    <p style={{ color: "var(--muted)", margin: "6px 0 0" }}>{event.detail}</p>
                  </article>
                ))}
              </div>
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="kicker">Verifier & offline export</div>
              {dispatch ? (
                <>
                  <p>{dispatch.verification.summary}</p>
                  <p className="mono" style={{ color: "var(--muted)", fontSize: 13 }}>
                    Margin to 8°C: {dispatch.verification.margins.coldHighC.toFixed(2)}°C · min SoC{" "}
                    {(dispatch.verification.margins.minSoc * 100).toFixed(1)}%
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      className="btn btn-copper"
                      onClick={() => download(`${siteId}-gridpulse-policy.json`, JSON.stringify(dispatch.edgePolicy, null, 2), "application/json")}
                    >
                      Export offline policy
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => download(`${siteId}-shift-brief.txt`, dispatch.edgePolicy.shiftBrief, "text/plain")}
                    >
                      Download shift brief
                    </button>
                  </div>
                  <pre
                    className="mono"
                    style={{
                      whiteSpace: "pre-wrap",
                      background: "#0c1a20",
                      padding: 12,
                      borderRadius: 12,
                      fontSize: 12,
                      marginTop: 12,
                    }}
                  >
                    {dispatch.edgePolicy.shiftBrief}
                  </pre>
                </>
              ) : (
                <p style={{ color: "var(--muted)" }}>The verifier report and offline policy appear after a dispatch run.</p>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

export default function ControlRoomPage() {
  return (
    <Suspense fallback={<main className="shell">Loading control room…</main>}>
      <ControlRoomInner />
    </Suspense>
  );
}
