import { maakRapport, VENSTER_DAGEN, type Periode, type Rapport } from "./rapport";
import type { GebruikStore } from "./store";
import { dagEnUur, dagPlus } from "./tijd";
import type { DagTotaal, GebruikersRegister } from "./types";
import type { BijwerkStatus } from "./bijwerken";

/**
 * De dagtotalen voor Beheer lezen. Een dagbestand verandert alleen als de cron
 * hem opnieuw schrijft; daarom houdt elke serverinstantie gelezen dagen vast
 * tot hun `uploadedAt` verandert.
 */

export type DagCache<T> = Map<string, { uploadedAt: number; totaal: T }>;

const cache: DagCache<DagTotaal> = new Map();

export async function leesDagen(store: GebruikStore, vandaag: string): Promise<{ dagen: Map<string, DagTotaal>; metenSinds: string | null }> {
  return leesDagBestanden(store, vandaag, cache);
}

/**
 * De dagbestanden (`dag/<dag>.json`) van de laatste `VENSTER_DAGEN` dagen, met
 * een eigen cache per soort meting (gebruik, modelgebruik).
 */
export async function leesDagBestanden<T>(
  store: GebruikStore,
  vandaag: string,
  cache: DagCache<T>
): Promise<{ dagen: Map<string, T>; metenSinds: string | null }> {
  const lijst = (await store.lijst("dag/"))
    .map((b) => ({ dag: /^dag\/(\d{4}-\d{2}-\d{2})\.json$/.exec(b.pathname)?.[1], pathname: b.pathname, uploadedAt: b.uploadedAt.getTime() }))
    .filter((b): b is { dag: string; pathname: string; uploadedAt: number } => Boolean(b.dag));
  const metenSinds = lijst.reduce<string | null>((min, b) => (min === null || b.dag < min ? b.dag : min), null);

  const vanaf = dagPlus(vandaag, -(VENSTER_DAGEN - 1));
  const nodig = lijst.filter((b) => b.dag >= vanaf && b.dag <= vandaag);
  const dagen = new Map<string, T>();
  const teLezen = nodig.filter((b) => {
    const c = cache.get(b.dag);
    if (c && c.uploadedAt === b.uploadedAt) {
      dagen.set(b.dag, c.totaal);
      return false;
    }
    return true;
  });
  for (let i = 0; i < teLezen.length; i += 15) {
    const deel = teLezen.slice(i, i + 15);
    const gelezen = await Promise.all(deel.map((b) => store.lees<T>(b.pathname).catch(() => null)));
    gelezen.forEach((totaal, j) => {
      if (!totaal) return;
      dagen.set(deel[j].dag, totaal);
      cache.set(deel[j].dag, { uploadedAt: deel[j].uploadedAt, totaal });
    });
  }
  return { dagen, metenSinds };
}

export async function leesRapport(store: GebruikStore, periode: Periode, nu = new Date()): Promise<{ rapport: Rapport; status: BijwerkStatus | null }> {
  const { dag: vandaag } = dagEnUur(nu);
  const [{ dagen, metenSinds }, register, status] = await Promise.all([
    leesDagen(store, vandaag),
    store.lees<GebruikersRegister>("gebruikers.json").then((r) => r ?? {}),
    store.lees<BijwerkStatus>("status.json"),
  ]);
  return { rapport: maakRapport({ dagen, register, periode, vandaag, metenSinds }), status };
}
