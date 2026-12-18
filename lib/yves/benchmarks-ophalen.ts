import { fetchMetaKern } from "@/lib/paid-ads/connectors/meta";
import { CPA_TEAM_DOELEN } from "@/lib/paid-ads/cpa-doelen";
import { RESULTAAT_DEFINITIES } from "@/lib/paid-ads/resultaten";
import { todayInAmsterdam } from "@/lib/ringside/seat-state";

import { vensters } from "./advertentiesets";
import { BENCHMARK_DAGEN, berekenBenchmarks, type Benchmarks } from "./benchmarks";
import { bewaarBenchmarks, leesBenchmarks } from "./opslag";

/**
 * De benchmarks per exploitatie: berekend uit de laatste 90 volledige dagen
 * van het account (met de koppeling van het Paid Ads-dashboard, dus met de
 * eigen resultaten), één keer per dag, en bewaard voor de chat.
 */

/** Zijn deze benchmarks van vandaag (Nederlandse tijd)? */
export function vanVandaag(b: Benchmarks | null, vandaag: string): boolean {
  if (!b) return false;
  return new Date(b.gemaakt).toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" }) === vandaag;
}

/** De benchmarks van vandaag: bewaard, of nu berekend en bewaard. Mag mislukken: dan `null`. */
export async function actueleBenchmarks(signal?: AbortSignal): Promise<Benchmarks | null> {
  const vandaag = todayInAmsterdam();
  const bewaard = await leesBenchmarks().catch(() => null);
  if (vanVandaag(bewaard, vandaag)) return bewaard;
  try {
    const venster = vensters(vandaag, BENCHMARK_DAGEN).nu;
    const kern = await fetchMetaKern(venster, { signal });
    const benchmarks = berekenBenchmarks({
      adSets: kern.adSets,
      context: kern.context,
      venster,
      nu: new Date(),
      teamDoelen: CPA_TEAM_DOELEN,
      definities: RESULTAAT_DEFINITIES,
    });
    await bewaarBenchmarks(benchmarks).catch((err) =>
      console.error("[yves/paid-ads/benchmarks] bewaren mislukt:", err instanceof Error ? err.message : err)
    );
    return benchmarks;
  } catch (err) {
    console.error("[yves/paid-ads/benchmarks] berekenen mislukt:", err instanceof Error ? err.message : err);
    // Liever de benchmarks van een eerdere dag dan geen.
    return bewaard;
  }
}
