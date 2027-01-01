# AI implementation

GridPulse uses artificial intelligence in a closed loop with a physics selector and a safety verifier. The language model never gets the last word on vaccine safety or diesel use.

## Models and transport

The server calls an OpenAI-compatible Chat Completions API.

Default configuration:

- Base URL: `https://api.groq.com/openai/v1`
- Primary model: `openai/gpt-oss-120b`
- Fallback model: `openai/gpt-oss-20b`
- Structured outputs: JSON Schema, `strict: true`
- Completion budget: `max_completion_tokens: 3000`, with `reasoning_effort: "low"` on gpt-oss models so reasoning tokens do not truncate the JSON

Keys stay on the server (`LLM_API_KEY`, or `GROQ_API_KEY` / `OPENAI_API_KEY`).

## Agent roles

1. **Forecaster** — not an LLM. It fetches live Open-Meteo data and computes peak GHI, afternoon irradiance, ambient range, and insolation. This saves quota and keeps weather grounded.
2. **Dispatch Strategist** — LLM. Receives the live weather digest, site hardware, baseline diesel and temperature numbers, and the active scenario. Returns a structured policy: battery reserve, generator thresholds, pre-cool window, deferrable window, and rationale.
3. **Adversarial Chaos** — LLM. Invents plausible compound faults (outage + cloud drop + door-open events) for the same site and weather. These are hypothetical stress cases, not claimed real events.
4. **Physics selector** — not an LLM. Treats the LLM policy as one candidate. It also scores the rule-based baseline, the naive baseline, a deterministic optimizer search, local refinements of the LLM set-points, and the previous best plan for that site and scenario. When the rule-based controller is safe, any candidate that uses more diesel is discarded. The selector then keeps the safest lowest-diesel remaining plan.
5. **Deterministic verifier** — runs the physics engine on nominal, injected, chaos, severe, fuel-starved, and Monte Carlo scenarios.

The UI trace shows the raw LLM diesel, the rule-based diesel, every scored candidate, and which candidate was shipped. A refined plan is labeled as a refinement. It is not presented as an unedited LLM success.

If the Strategist call fails, GridPulse runs the same selector without an LLM candidate and labels the result **FALLBACK**.

## Call budget

A cold dispatch uses at most two LLM calls: Strategist, then Chaos. There is no revision call. A failed primary model may retry the fallback model only if that retry still fits inside the two-call cap. Identical weather fingerprints and injection settings are cached for 30 minutes. A local limiter caps 8 calls/minute and 80 calls/day, under Groq free-tier ceilings of 10/min and 100/day. Fleet and Benchmark pages do not call the LLM.

If the key is missing, the model errors, or the limiter trips, GridPulse runs the deterministic planner and labels the result **FALLBACK**.

## Why a safe LLM plan can still be rejected

A plan can keep the cold room inside 2–8°C and still waste diesel, for example by starting the generator as soon as the grid fails. The old repair path left a feasible LLM plan unchanged. The selector now scores diesel on the same scenario the judge sees, so a wasteful but safe proposal cannot become the headline plan.

## Anti-hallucination rules

- Weather numbers in prompts come from the latest Open-Meteo response.
- Baseline diesel and temperature numbers come from the physics engine.
- Policy fields are schema-validated and clamped to hardware limits.
- Safety claims come only from simulated traces and the verifier.
- Diesel comparisons come from the same physics engine used for the baselines.
- Chaos scenarios are marked as stress tests.
- Fallback and refinement paths are labeled.

## What the model is not allowed to do

The model cannot mark a plan verified, invent a live clinic sensor reading, skip the cold-room envelope, or ship a plan that is worse than a safe rule-based baseline on the same scenario. Those checks are code.
