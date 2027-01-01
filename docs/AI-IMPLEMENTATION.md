# AI implementation

GridPulse uses artificial intelligence in a closed loop with a physics verifier. The language model never gets the last word on vaccine safety.

## Models and transport

The server calls an OpenAI-compatible Chat Completions API.

Default configuration:

- Base URL: `https://api.groq.com/openai/v1`
- Primary model: `openai/gpt-oss-120b`
- Fallback model: `openai/gpt-oss-20b`
- Structured outputs: JSON Schema, `strict: true`

Keys stay on the server (`LLM_API_KEY`, or `GROQ_API_KEY` / `OPENAI_API_KEY`).

## Agent roles

1. **Forecaster** — not an LLM. It fetches live Open-Meteo data and computes peak GHI, afternoon irradiance, ambient range, and insolation. This saves quota and keeps weather grounded.
2. **Dispatch Strategist** — LLM. Receives the live weather digest, site hardware, baseline diesel and temperature numbers, and the active scenario. Returns a structured policy: battery reserve, generator thresholds, pre-cool window, deferrable window, and rationale.
3. **Adversarial Chaos** — LLM. Invents plausible compound faults (outage + cloud drop + door-open events) for the same site and weather. These are hypothetical stress cases, not claimed real events.
4. **Deterministic verifier** — runs the physics engine on nominal, injected, chaos, severe, fuel-starved, and Monte Carlo scenarios.

If the verifier rejects a required scenario, the Strategist gets one revision call with the exact breach summary. If the plan is still unsafe, a deterministic optimizer repairs set-points. Repair is labeled in the UI and is not presented as an LLM success.

## Call budget

A cold dispatch uses at most three LLM calls: Strategist, Chaos, optional revision. Identical weather fingerprints and injection settings are cached for 30 minutes. A local limiter caps 8 calls/minute and 80 calls/day, under Groq free-tier ceilings of 10/min and 100/day. Fleet and Benchmark pages do not call the LLM.

If the key is missing, the model errors, or the limiter trips, GridPulse runs the deterministic planner and labels the result **FALLBACK**.

## Anti-hallucination rules

- Weather numbers in prompts come from the latest Open-Meteo response.
- Baseline diesel and temperature numbers come from the physics engine.
- Policy fields are schema-validated and clamped to hardware limits.
- Safety claims come only from simulated traces and the verifier.
- Chaos scenarios are marked as stress tests.
- Fallback and repair paths are labeled.

## What the model is not allowed to do

The model cannot mark a plan verified, invent a live clinic sensor reading, or skip the cold-room envelope. Those checks are code.
