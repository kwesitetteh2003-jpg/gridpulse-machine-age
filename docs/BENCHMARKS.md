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

The LLM is excluded from the published suite so a 500-scenario run does not exhaust free-tier quota. Interactive dispatch still uses live agents when a key is configured.

Results are written to `benchmarks/results.json`. The Benchmark page reads that file.

## Latest run

- Generated: `2027-01-01T05:15:48.165Z`
- Live weather fetched: `2027-01-01T05:15:47.704Z` from Open-Meteo
- Total scenarios: **500** (100 per city)
- Facility physics: simulated

In this run every controller kept the cold room inside 2–8°C on the Monte Carlo set, because the modeled clinics still had diesel available. The safety story is therefore about **verified power continuity plus residual risk**, not a fabricated breach rate. The interactive verifier separately runs a fuel-starved overnight case; that case can return `cannot-guarantee`.

| City | Naive mean diesel | Rule-based mean diesel | GridPulse mean diesel | Diesel cut vs naive | GridPulse breach rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Accra Ridge Clinic, Ghana | 4.041 L | 1.009 L | 0.974 L | 75.9% | 0% |
| Lagos Mainland Clinic, Nigeria | 2.709 L | 0.357 L | 0.323 L | 88.1% | 0% |
| Nairobi East Pharmacy Clinic, Kenya | 1.656 L | 0.022 L | 0.019 L | 98.9% | 0% |
| Austin Resilience Clinic, USA | 2.736 L | 0.017 L | 0.003 L | 99.9% | 0% |
| Manila Bay Clinic, Philippines | 2.296 L | 0.322 L | 0.247 L | 89.3% | 0% |

CO₂ cuts match diesel cuts because both scale with litres burned (`2.68 kg/L`).

GridPulse beat the naive diesel-on-outage baseline in every city. Against the already conservative rule-based controller, the gain was smaller: Accra 1.009 L → 0.974 L, Manila 0.322 L → 0.247 L. That is the measured result, not a target.

Mean maximum cold-room temperatures stayed near 5.6–6.0°C for GridPulse in this weather window.
