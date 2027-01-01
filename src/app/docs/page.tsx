export default function DocsPage() {
  return (
    <main className="shell" style={{ paddingBottom: 40 }}>
      <section className="panel" style={{ padding: 22, marginTop: 12 }}>
        <div className="kicker">Technical notes for judges</div>
        <h1 style={{ fontFamily: "var(--font-fraunces)", fontSize: 42, margin: "8px 0" }}>How GridPulse actually works</h1>
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Open-Meteo supplies live irradiance and ambient temperature. The clinic, battery, generator, and vaccine cold
          room are a 96-step physics model. Strategist and Chaos agents call an OpenAI-compatible API when a server key is
          present. A physics selector scores that proposal against the rule-based baseline, and a deterministic verifier
          decides whether the shipped plan is safe.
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
          The LLM proposal is a candidate, not the shipped plan. A physics selector also scores the rule-based baseline,
          the previous best plan, and local refinements, then keeps the safest lowest-diesel plan. When the rule-based
          controller is safe, the shipped GridPulse plan uses no more diesel than that baseline.
        </p>
        <p>
          The verifier reports <strong>verified</strong>, <strong>failed</strong>, or <strong>cannot-guarantee</strong>.
          <strong> cannot-guarantee</strong> means the required plan held and the verifier refused to hide residual stress
          cases it cannot prove. That disclosure is a safety strength, not a failed dispatch.
        </p>
        <p>
          Full write-ups live in <span className="mono">README.md</span>, <span className="mono">docs/ARCHITECTURE.md</span>,{" "}
          <span className="mono">docs/AI-IMPLEMENTATION.md</span>, and <span className="mono">docs/BENCHMARKS.md</span>.
        </p>
      </section>
    </main>
  );
}
