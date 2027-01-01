# GridPulse architecture

## Honesty boundary

| Signal | Source |
| --- | --- |
| GHI, DNI, DHI, temperature, humidity, cloud cover, wind, precipitation | Live Open-Meteo forecast |
| Clinic PV size, battery, generator, loads, cold-room thermal parameters | Reference simulation model |
| Grid outages | Injected or Monte Carlo scenarios |
| LLM text and policy parameters | Live model, when `LLM_API_KEY` is set |

## Time base

The planner builds a 24-hour horizon from the current local hour, interpolated to 96 steps of 15 minutes (`DT_HOURS = 0.25`).

## Photovoltaics

Open-Meteo `shortwave_radiation` is global horizontal irradiance in W/m², reported as a preceding-hour mean. GridPulse interpolates that series and converts it with:

```
T_cell = T_amb + 0.03 * GHI
P_pv = min(P_inverter, P_kwp * GHI/1000 * 0.82 * max(0.7, 1 - 0.004*(T_cell-25)))
```

Scenario cloud windows multiply GHI by a factor in `(0, 1]`.

## Battery

LiFePO4 state of charge:

```
SoC := SoC + (P_charge * η_c - P_discharge / η_d) * dt / E_kwh
```

While the grid is up, the policy holds `batteryReserveSoc` and may charge from PV surplus and grid. During an outage the battery may discharge to `batteryEmergencyFloor`.

## Cold room

A lumped Newton model:

```
C dT/dt = (T_amb - T)/R + Q_door - Q_cool
Q_cool = P_compressor * COP   when the compressor is powered and on
```

The thermostat holds a band inside the hard WHO-style envelope of 2.0–8.0°C. Pre-cooling can pull the room toward ~3.1°C while solar or grid power is available. If critical power is unmet, the compressor stops and the room warms.

## Diesel generator

```
fuel_L = (idle_L_per_h + slope_L_per_kWh * P_gen) * dt
CO2_kg = fuel_L * 2.68
```

If remaining fuel cannot support the requested generator output, unmet load is recorded. A fuel-starved residual scenario uses this path.

## Controllers

- **Naive:** diesel starts as soon as the grid fails; no pre-cool; deferrable loads stay on their daytime clock.
- **Rule-based:** hold 82% SoC on grid, shed deferrable loads in an outage, start diesel at 30% SoC.
- **GridPulse:** LLM or deterministic search over reserve, generator hysteresis, diesel-on-outage, pre-cool, and deferrable windows. The physics engine scores every candidate.

## Verifier invariants

A scenario fails if any step:

- cold room `T > 8` or `T < 2`
- critical load unmet
- battery SoC below the emergency floor

Guarantee levels:

- `verified` — required and residual scenarios passed
- `failed` — a required scenario breached
- `cannot-guarantee` — required scenarios passed, but a residual stress case (severe overnight outage, fuel starvation, or Monte Carlo) still breached

## Offline compiler

The verified policy is compiled to:

- JSON rule table
- MQTT payload
- Home Assistant automation stub
- printable shift brief

These artifacts are meant to run after export without cellular internet. They are not a certified medical-device controller.

## Multi-site and telemetry

Fleet mode fetches Open-Meteo for every reference site and scores the deterministic planner. `POST /api/telemetry` accepts JSON or CSV samples for later comparison with the simulated cold room. In-memory storage is process-local, which is enough for a demo and is documented as such.
