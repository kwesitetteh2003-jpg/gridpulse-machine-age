import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { benchmarkSite } from "../src/lib/benchmark/run";
import { SITES } from "../src/lib/sites";
import { fetchWeatherForSites } from "../src/lib/weather/open-meteo";

const CITIES = ["accra-ridge", "lagos", "nairobi", "austin", "manila"];
const SCENARIOS = 100;

async function main() {
  const sites = CITIES.map((id) => {
    const site = SITES.find((item) => item.id === id);
    if (!site) throw new Error(`Missing site ${id}`);
    return site;
  });
  const weather = await fetchWeatherForSites(sites);
  const cities = sites.map((site) => benchmarkSite(site, weather[site.id], SCENARIOS));
  const payload = {
    generatedAt: new Date().toISOString(),
    liveWeatherSource: "https://api.open-meteo.com/v1/forecast",
    simulatedFacility: true,
    planner: "deterministic GridPulse optimizer + physics verifier (LLM reserved for interactive dispatch)",
    scenariosPerCity: SCENARIOS,
    totalScenarios: SCENARIOS * cities.length,
    cities,
  };
  const dir = path.join(process.cwd(), "benchmarks");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "results.json"), JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
