import { randomBytes } from "node:crypto";
import { BlobError, BlobPreconditionFailedError, get, list, put } from "@vercel/blob";

import type { Analyse, Voorstel } from "./analyse";
import type { Benchmarks } from "./benchmarks";
import type { Learning } from "./learnings";
import { tijdSleutel, type LogRegel } from "./logboek";
import type { GeplandeUitzet } from "./planning";
import type { TijdelijkBudget } from "./tijdelijk-budget";

/**
 * Opslag van `/yves/paid-ads` in Vercel Blob (privé):
 * - `yves-paid-ads/analyse.json`: de laatste analyse, met per aanbeveling het
 *   besluit (doorgevoerd, zelf gedaan, afgewezen).
 * - `yves-paid-ads/logboek/<tijd>-<id>.json`: één bestand per wijziging, zodat
 *   twee wijzigingen tegelijk elkaar niet overschrijven.
 * - `yves-paid-ads/voorstellen/<id>.json`: één bestand per voorstel uit de chat,
 *   met het besluit.
 * - `yves-paid-ads/benchmarks.json`: de laatste benchmarks per exploitatie.
 * - `yves-paid-ads/learnings.json`: de learnings per exploitatie, voorgesteld
 *   door de analyse en goedgekeurd (of afgewezen) door het Paid Team.
 * - `yves-paid-ads/planning.json`: de advertenties die op een vast moment uit
 *   gaan, en de tijdelijke budgetten per advertentieset. Eén bestand, zodat
 *   de cron het met één keer lezen kan bekijken;
 *   wijzigen gaat met de ETag, zodat twee wijzigingen tegelijk elkaar niet
 *   overschrijven.
 */

const PREFIX = "yves-paid-ads/";
const ANALYSE = `${PREFIX}analyse.json`;
const LOGBOEK = `${PREFIX}logboek/`;
const VOORSTELLEN = `${PREFIX}voorstellen/`;
const PLANNING = `${PREFIX}planning.json`;
const BENCHMARKS = `${PREFIX}benchmarks.json`;
const LEARNINGS = `${PREFIX}learnings.json`;
const PLANNING_POGINGEN = 4;
const MAX_LOGBOEK = 200;
const MAX_VOORSTELLEN = 30;
const ID_RE = /^[a-f0-9]{16}$/;

export function nieuwId(): string {
  return randomBytes(8).toString("hex");
}

async function leesJson<T>(pathname: string): Promise<T | null> {
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result?.stream) return null;
  return JSON.parse(await new Response(result.stream).text()) as T;
}

async function schrijfJson(pathname: string, data: unknown): Promise<void> {
  await put(pathname, JSON.stringify(data), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function leesLaatsteAnalyse(): Promise<Analyse | null> {
  return leesJson<Analyse>(ANALYSE);
}

export async function bewaarAnalyse(analyse: Analyse): Promise<void> {
  await schrijfJson(ANALYSE, analyse);
}

export async function leesBenchmarks(): Promise<Benchmarks | null> {
  return leesJson<Benchmarks>(BENCHMARKS);
}

export async function bewaarBenchmarks(benchmarks: Benchmarks): Promise<void> {
  await schrijfJson(BENCHMARKS, benchmarks);
}

export async function schrijfLogboek(regels: LogRegel[]): Promise<void> {
  await Promise.all(regels.map((r) => schrijfJson(`${LOGBOEK}${tijdSleutel(r.tijd)}-${r.id}.json`, r)));
}

/** De laatste wijzigingen, nieuwste eerst. */
export async function leesLogboek(max = MAX_LOGBOEK): Promise<LogRegel[]> {
  const paden: string[] = [];
  let cursor: string | undefined;
  do {
    const res = await list({ prefix: LOGBOEK, cursor, limit: 1000 });
    paden.push(...res.blobs.map((b) => b.pathname));
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  const nieuwste = paden.sort().reverse().slice(0, max);
  const regels = await Promise.all(nieuwste.map((p) => leesJson<LogRegel>(p).catch(() => null)));
  return regels.filter((r): r is LogRegel => r !== null);
}

export async function bewaarVoorstel(voorstel: Voorstel): Promise<void> {
  await schrijfJson(`${VOORSTELLEN}${voorstel.id}.json`, voorstel);
}

export async function leesVoorstel(id: string): Promise<Voorstel | null> {
  if (!ID_RE.test(id)) return null;
  return leesJson<Voorstel>(`${VOORSTELLEN}${id}.json`);
}

/** De laatste voorstellen uit de chat, nieuwste eerst. */
export async function leesVoorstellen(max = MAX_VOORSTELLEN): Promise<Voorstel[]> {
  const { blobs } = await list({ prefix: VOORSTELLEN, limit: 1000 });
  const recent = blobs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(0, max);
  const voorstellen = await Promise.all(recent.map((b) => leesJson<Voorstel>(b.pathname).catch(() => null)));
  return voorstellen.filter((v): v is Voorstel => v !== null).sort((a, b) => b.gemaakt.localeCompare(a.gemaakt));
}

/** Alles wat de planning onthoudt. */
export interface PlanningBestand {
  items: GeplandeUitzet[];
  budgetten: TijdelijkBudget[];
}

/** Een JSON-bestand met zijn ETag; `null` als het er nog niet is. */
async function leesMetEtag<T>(pad: string): Promise<{ data: T | null; etag: string | null }> {
  const result = await get(pad, { access: "private", useCache: false });
  if (!result?.stream) return { data: null, etag: null };
  return { data: JSON.parse(await new Response(result.stream).text()) as T, etag: result.blob.etag };
}

/**
 * Wijzigt een JSON-bestand: lezen, `wijzig` toepassen en terugschrijven, alleen
 * als niemand anders het intussen wijzigde (ETag). Anders opnieuw, met de
 * nieuwe stand. `wijzig` geeft `null` terug als er niets te schrijven is.
 */
async function wijzigJson<T>(pad: string, uit: (data: unknown) => T, wijzig: (huidig: T) => T | null, wat: string): Promise<T | null> {
  for (let poging = 0; poging < PLANNING_POGINGEN; poging++) {
    const { data, etag } = await leesMetEtag<unknown>(pad);
    const nieuw = wijzig(uit(data));
    if (!nieuw) return null;
    try {
      await put(pad, JSON.stringify(nieuw), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
      return nieuw;
    } catch (err) {
      // Intussen gewijzigd (of net door een ander aangemaakt): opnieuw.
      if (err instanceof BlobPreconditionFailedError || (!etag && err instanceof BlobError)) continue;
      throw err;
    }
  }
  throw new Error(`${wat} werd tegelijk door iemand anders gewijzigd. Probeer het opnieuw.`);
}

function planningUit(data: unknown): PlanningBestand {
  const d = (data && typeof data === "object" ? data : {}) as Partial<PlanningBestand>;
  return { items: Array.isArray(d.items) ? d.items : [], budgetten: Array.isArray(d.budgetten) ? d.budgetten : [] };
}

/** De planning: advertenties die op een vast moment uit of aan gaan en tijdelijke budgetten, ook wat al klaar is. */
export async function leesPlanning(): Promise<PlanningBestand> {
  return planningUit((await leesMetEtag<unknown>(PLANNING)).data);
}

/** Wijzigt de planning (met de ETag); `wijzig` geeft `null` als er niets te schrijven is. */
export function wijzigPlanning(wijzig: (bestand: PlanningBestand) => PlanningBestand | null): Promise<PlanningBestand | null> {
  return wijzigJson(PLANNING, planningUit, wijzig, "De planning");
}

function learningsUit(data: unknown): Learning[] {
  const d = (data && typeof data === "object" ? data : {}) as { learnings?: unknown };
  return Array.isArray(d.learnings) ? (d.learnings as Learning[]) : [];
}

/** De learnings van het Paid Team: voorgesteld door de analyse, goedgekeurd of afgewezen. */
export async function leesLearnings(): Promise<Learning[]> {
  return learningsUit((await leesMetEtag<unknown>(LEARNINGS)).data);
}

/** Wijzigt de learnings (met de ETag); `wijzig` geeft `null` als er niets te schrijven is. */
export async function wijzigLearnings(wijzig: (learnings: Learning[]) => Learning[] | null): Promise<Learning[] | null> {
  const uit = await wijzigJson(
    LEARNINGS,
    (data) => ({ learnings: learningsUit(data) }),
    (huidig) => {
      const nieuw = wijzig(huidig.learnings);
      return nieuw ? { learnings: nieuw } : null;
    },
    "De learnings"
  );
  return uit ? uit.learnings : null;
}
