export default function DocsPage() {
  return (
    <main className="shell" style={{ paddingBottom: 40 }}>
      <section className="panel" style={{ padding: 22, marginTop: 12 }}>
        <div className="kicker">Technical notes for judges</div>
        <h1 style={{ fontFamily: "var(--font-fraunces)", fontSize: 42, margin: "8px 0" }}>How GridPulse actually works</h1>
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Open-Meteo supplies live irradiance and ambient temperature. The clinic, battery, generator, and vaccine cold
          room are a 96-step physics model. Strategist and Chaos agents call an OpenAI-compatible API when a server key is
          present. A deterministic verifier, not the language model, decides whether a plan is safe.
        </p>
        <h2 style={{ fontFamily: "var(--font-fraunces)" }}>What is live</h2>
        <ul>
          <li>Solar radiation, cloud cover, temperature, humidity, wind, and precipitation from Open-Meteo.</li>
          <li>LLM proposals and chaos scenarios, when <span className="mono">LLM_API_KEY</span> is configured.</li>
        </ul>
        <h2 style={{ fontFamily: "var(--font-fraunces)" }}>What is simulated</h2>
        <ul>
          <li>Clinic hardware, loads, battery SoC, diesel use, and cold-room temperature.</li>
          <li>Outage windows, including injected blackouts and Monte Carlo dumsor-style cuts.</li>
        </ul>
        <h2 style={{ fontFamily: "var(--font-fraunces)" }}>Safety honesty</h2>
        <p>
          The verifier reports <strong>verified</strong>, <strong>failed</strong>, or <strong>cannot-guarantee</strong>.
          Required scenarios can pass while a severe overnight outage still breaks the cold chain. That residual risk is
          shown instead of a fake 100% claim.
        </p>
        <p>
          Full write-ups live in <span className="mono">README.md</span>, <span className="mono">docs/ARCHITECTURE.md</span>,{" "}
          <span className="mono">docs/AI-IMPLEMENTATION.md</span>, and <span className="mono">docs/BENCHMARKS.md</span>.
        </p>
      </section>
    </main>
  );
}
