# GridPulse

GridPulse helps clinics that lose grid power without warning keep vaccine cold rooms between **2°C and 8°C** while using less diesel. It combines live Open-Meteo solar and weather data, a 96-step physics model of a clinic microgrid, LLM agents that propose and stress-test dispatch plans, and a deterministic safety verifier.

A judge can open the app and use it immediately. There is no login.

- **Live app:** https://gridpulse-machine-age.vercel.app
- **Source:** https://github.com/kwesitetteh2003-jpg/gridpulse-machine-age

**Live weather is real. Clinic hardware, loads, battery state, diesel use, and cold-room temperature are simulated.** Outage windows are scenario inputs, not a live ECG feed.

## What you can do

1. Open the control room. GridPulse fetches live irradiance and temperature for the selected site.
2. Inspect naive and rule-based baselines on that weather.
3. Inject a surprise blackout or cloud drop.
4. Run autonomous dispatch. If a server LLM key is configured, the Strategist and Chaos agents call a real OpenAI-compatible API. If not, the UI labels a deterministic fallback.
5. Read the verifier result: `verified`, `failed`, or `cannot-guarantee`.
6. Export an offline JSON / MQTT / Home Assistant policy and a technician shift brief.
7. Compare sites on the Fleet page and inspect measured benchmark numbers.

## Quick start

```bash
npm install
cp .env.example .env.local
# optional: set LLM_API_KEY for live agents
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test
npm run benchmark
npm run build
```

## Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `LLM_API_KEY` | For live AI | Server-side key for an OpenAI-compatible API |
| `LLM_BASE_URL` | No | Defaults to `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | No | Defaults to `openai/gpt-oss-120b` |
| `LLM_FALLBACK_MODEL` | No | Defaults to `openai/gpt-oss-20b` |
| `GROQ_API_KEY` / `OPENAI_API_KEY` | No | Aliases if `LLM_API_KEY` is unset |

Open-Meteo needs no key. Groq free-tier limits are respected with response caching, a local 8 requests/minute and 80 requests/day cap, and no LLM use on Fleet or Benchmark pages.

## Architecture

- Next.js App Router on Vercel-compatible Node routes
- Live weather: `GET https://api.open-meteo.com/v1/forecast`
- Physics: PV, LiFePO4 battery, diesel fuel curve, Newton cold-room model
- Agents: live-data Forecaster, LLM Strategist, LLM Chaos, deterministic Verifier
- Offline compiler: JSON rules, MQTT payload, Home Assistant stub, shift brief
- Telemetry ingest: `POST /api/telemetry` JSON or CSV

See `docs/ARCHITECTURE.md`, `docs/AI-IMPLEMENTATION.md`, and `docs/BENCHMARKS.md`.

## Benchmark

The 1 January 2027 05:15 UTC run used live Open-Meteo weather and 500 Monte Carlo scenarios. GridPulse mean diesel versus the naive diesel-on-outage baseline:

| City | Naive | GridPulse | Diesel cut |
| --- | ---: | ---: | ---: |
| Accra | 4.041 L | 0.974 L | 75.9% |
| Lagos | 2.709 L | 0.323 L | 88.1% |
| Nairobi | 1.656 L | 0.019 L | 98.9% |
| Austin | 2.736 L | 0.003 L | 99.9% |
| Manila | 2.296 L | 0.247 L | 89.3% |

All three controllers recorded a 0% cold-chain breach rate on that Monte Carlo set because diesel was still available. Re-run `npm run benchmark` to refresh `benchmarks/results.json`. The suite uses the deterministic planner so it does not consume LLM quota. Details: `docs/BENCHMARKS.md`.

## Creator

**Rufus Worlanyo** is a software developer. He designed and built GridPulse solo, from product design and interface to backend, API integration and deployment.

## Limits

- Facility telemetry is optional ingest, not a live clinic SCADA connection.
- Named sites are reference models at real coordinates, not claimed inventories of real clinics.
- A 24-hour horizon cannot prove safety beyond that window.
- If the LLM key is missing or rate-limited, GridPulse falls back and says so.
