# Benchmarks

Reproduce with:

```bash
npm run benchmark
```

The script fetches live Open-Meteo weather for Accra, Lagos, Nairobi, Austin, and Manila, then runs 100 Monte Carlo scenarios per city. Each scenario can include random outages, cloud drops, door-open events, and a random initial state of charge.

Controllers:

- Naive inverter / diesel-on-outage
- Rule-based hybrid
- GridPulse deterministic planner (same policy schema the LLM uses)

The LLM is excluded from the published suite so a 500-scenario run does not exhaust free-tier quota. Interactive dispatch still uses live agents when a key is configured. On that interactive path, the physics selector also refuses to ship a plan that uses more diesel than a safe rule-based baseline on the same scenario.

Results are written to `benchmarks/results.json`. The Benchmark page reads that file.

## Latest run

- Generated: `2027-01-01T06:06:36.947Z`
- Live weather fetched: `2027-01-01T06:06:36.475Z` from Open-Meteo
- Total scenarios: **500** (100 per city)
- Facility physics: simulated

In this run every controller kept the cold room inside 2–8°C on the Monte Carlo set, because the modeled clinics still had diesel available. The safety story is therefore about **verified power continuity plus residual risk**, not a fabricated breach rate. The interactive verifier separately runs a fuel-starved overnight case; that case can return `cannot-guarantee`, which means the required plan held and residual risk is disclosed.

| City | Naive mean diesel | Rule-based mean diesel | GridPulse mean diesel | Diesel cut vs naive | GridPulse breach rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Accra Ridge Clinic, Ghana | 4.041 L | 1.043 L | 0.967 L | 76.1% | 0% |
| Lagos Mainland Clinic, Nigeria | 2.706 L | 0.338 L | 0.316 L | 88.3% | 0% |
| Nairobi East Pharmacy Clinic, Kenya | 1.681 L | 0.037 L | 0.030 L | 98.2% | 0% |
| Austin Resilience Clinic, USA | 2.922 L | 0.029 L | 0.011 L | 99.6% | 0% |
| Manila Bay Clinic, Philippines | 2.314 L | 0.341 L | 0.269 L | 88.4% | 0% |

CO₂ cuts match diesel cuts because both scale with litres burned (`2.68 kg/L`).

GridPulse beat the naive diesel-on-outage baseline in every city. Against the already conservative rule-based controller, the gain was smaller: Accra 1.043 L → 0.967 L, Manila 0.341 L → 0.269 L. That is the measured result, not a target.

Mean maximum cold-room temperatures stayed near 5.6–5.7°C for GridPulse in this weather window.
