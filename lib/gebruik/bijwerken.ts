import { leegTotaal, telOp, voegAllesSamen } from "./optellen";
import type { GebruikStore } from "./store";
import { dagEnUur, dagPlus } from "./tijd";
import type { DagTotaal, GebruikEvent, GebruikersRegister, RuwBatch, Totaal } from "./types";

/**
 * De cron (`/api/cron/gebruik`, elk kwartier): ruwe events optellen tot uren
 * en dagen, het register van eerste en laatste keer bijwerken, en opruimen.
 *
 * Alles is opnieuw te draaien zonder dubbeltellingen. Een uurtotaal onthoudt
 * uit hoeveel ruwe bestanden het is opgeteld; komt er een bestand bij (ook een
 * late batch), dan wordt dat uur opnieuw opgeteld uit alle bestanden van dat
 * uur. Een dag is de som van zijn uren.
 *
 * Het optellen per uur en dag (`telOpPerUurEnDag`) en het opruimen van ruwe
 * bestanden, uren en dagen zijn los te gebruiken: het modelgebruik
 * (`lib/modellen/gebruik-opslag.ts`) telt zo op in zijn eigen map.
 */

/** Ruwe events en uurtotalen bewaren we zo lang. */
export const BEWAAR_RUW_DAGEN = 30;
/** Dagtotalen en het register: 25 maanden, om een jaar met het vorige te vergelijken. */
export const BEWAAR_DAGEN = 761;
/** Zoveel dagen terug kijkt een gewone run of er iets op te tellen is. */
export const STANDAARD_TERUG = 2;

export interface UurBestand<T = Totaal> {
  dag: string;
  uur: string;
  /** Uit zoveel ruwe bestanden is dit uur opgeteld. */
  bronnen: number;
  totaal: T;
}

/** Wat een soort meting zelf doet bij het optellen; de rest (uren, dagen, opnieuw optellen) is gedeeld. */
export interface Optelling<T extends object> {
  /** Telt de ruwe bestanden van één uur op (onleesbare bestanden zijn `null`). */
  telUur(bestanden: (unknown | null)[]): T;
  /** Telt de uren van een dag op tot één totaal. */
  voegSamen(totalen: T[]): T;
}

export interface BijwerkStatus {
  bijgewerktOp: string;
  uren: number;
  dagen: string[];
}

export interface Verslag {
  uren: string[];
  dagen: string[];
  opgeruimd: { ruw: number; dagen: number; gebruikers: number } | null;
}

async function leesVeel<T>(store: GebruikStore, paden: string[]): Promise<(T | null)[]> {
  const uit: (T | null)[] = [];
  for (let i = 0; i < paden.length; i += 15) {
    uit.push(...(await Promise.all(paden.slice(i, i + 15).map((p) => store.lees<T>(p).catch(() => null)))));
  }
  return uit;
}

/** `ruw/<dag>/<uur>/<bestand>` → `<dag>/<uur>` */
function uurSleutel(pathname: string): string | null {
  const m = /^ruw\/(\d{4}-\d{2}-\d{2})\/(\d{2})\//.exec(pathname);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** `uur/<dag>/<uur>-<bronnen>.json` → uur en aantal bronnen. */
function leesUurNaam(pathname: string): { dag: string; uur: string; bronnen: number } | null {
  const m = /^uur\/(\d{4}-\d{2}-\d{2})\/(\d{2})-(\d+)\.json$/.exec(pathname);
  return m ? { dag: m[1], uur: m[2], bronnen: Number(m[3]) } : null;
}

/** Per uur het nieuwste uurbestand (het meeste bronnen); oudere zijn overgebleven na een mislukte opruiming. */
function uurBestandenPerUur(pathnames: string[]): Map<string, { pathname: string; bronnen: number }> {
  const uit = new Map<string, { pathname: string; bronnen: number }>();
  for (const pathname of pathnames) {
    const u = leesUurNaam(pathname);
    if (!u) continue;
    const sleutel = `${u.dag}/${u.uur}`;
    const huidig = uit.get(sleutel);
    if (!huidig || u.bronnen > huidig.bronnen) uit.set(sleutel, { pathname, bronnen: u.bronnen });
  }
  return uit;
}

async function bouwDag<T extends object>(store: GebruikStore, optelling: Optelling<T>, dag: string): Promise<T & { dag: string }> {
  const perUur = uurBestandenPerUur((await store.lijst(`uur/${dag}/`)).map((b) => b.pathname));
  const bestanden = await leesVeel<UurBestand<T>>(store, [...perUur.values()].map((u) => u.pathname));
  const totaal = optelling.voegSamen(bestanden.filter((b): b is UurBestand<T> => b !== null).map((b) => b.totaal));
  return { dag, ...totaal };
}

/**
 * Telt de ruwe bestanden van `dagen` op tot uren (`uur/<dag>/<uur>-<bronnen>.json`)
 * en bouwt de dagen met een gewijzigd uur opnieuw op (`dag/<dag>.json`). Geeft de
 * opnieuw opgetelde uren en de nieuwe dagtotalen terug.
 */
export async function telOpPerUurEnDag<T extends object>(
  store: GebruikStore,
  optelling: Optelling<T>,
  dagen: string[]
): Promise<{ uren: { dag: string; uur: string }[]; dagen: (T & { dag: string })[] }> {
  // Welke uren hebben ruwe bestanden, en hoeveel?
  const perUur = new Map<string, string[]>();
  for (const dag of dagen) {
    for (const b of await store.lijst(`ruw/${dag}/`)) {
      const sleutel = uurSleutel(b.pathname);
      if (!sleutel) continue;
      perUur.set(sleutel, [...(perUur.get(sleutel) ?? []), b.pathname]);
    }
  }

  // Een uur opnieuw optellen als het nog geen totaal heeft, of als er bestanden bij zijn gekomen.
  // Het aantal bronnen staat in de naam van het uurbestand, dus daarvoor hoeft niets gelezen te worden.
  const uurBestanden: string[] = [];
  for (const dag of dagen) uurBestanden.push(...(await store.lijst(`uur/${dag}/`)).map((b) => b.pathname));
  const bestaand = uurBestandenPerUur(uurBestanden);
  const teDoen: { dag: string; uur: string; paden: string[] }[] = [];
  for (const [sleutel, paden] of perUur) {
    const [dag, uur] = sleutel.split("/");
    if (bestaand.get(sleutel)?.bronnen !== paden.length) teDoen.push({ dag, uur, paden: [...paden].sort() });
  }
  for (const { dag, uur, paden } of teDoen) {
    const uurBestand: UurBestand<T> = { dag, uur, bronnen: paden.length, totaal: optelling.telUur(await leesVeel<unknown>(store, paden)) };
    await store.schrijf(`uur/${dag}/${uur}-${paden.length}.json`, uurBestand);
    const oud = uurBestanden.filter((p) => p.startsWith(`uur/${dag}/${uur}-`) && p !== `uur/${dag}/${uur}-${paden.length}.json`);
    await store.verwijder(oud);
  }

  // De dagen met een gewijzigd uur opnieuw opbouwen.
  const gewijzigd: (T & { dag: string })[] = [];
  for (const dag of [...new Set(teDoen.map((t) => t.dag))].sort()) {
    const totaal = await bouwDag(store, optelling, dag);
    await store.schrijf(`dag/${dag}.json`, totaal);
    gewijzigd.push(totaal);
  }
  return { uren: teDoen.map(({ dag, uur }) => ({ dag, uur })), dagen: gewijzigd };
}

/** De optelling van de gebruiksevents. */
const GEBRUIK: Optelling<Totaal> = {
  telUur(bestanden) {
    const events: GebruikEvent[] = bestanden.flatMap((b) => {
      const batch = b as RuwBatch | null;
      return Array.isArray(batch?.events) ? batch.events : [];
    });
    return telOp(events);
  },
  voegSamen: voegAllesSamen,
};

/** Werkt het register bij met een dag. Opnieuw draaien geeft hetzelfde. */
export function werkRegisterBij(register: GebruikersRegister, dag: DagTotaal): GebruikersRegister {
  const uit: GebruikersRegister = { ...register };
  for (const g of dag.gebruikers) {
    const oud = uit[g];
    uit[g] = oud
      ? { eerste: oud.eerste < dag.dag ? oud.eerste : dag.dag, laatst: oud.laatst > dag.dag ? oud.laatst : dag.dag, tools: { ...oud.tools } }
      : { eerste: dag.dag, laatst: dag.dag, tools: {} };
  }
  for (const [tool, t] of Object.entries(dag.tools)) {
    for (const g of t.gebruikers) {
      const h = uit[g];
      if (!h) continue;
      if (!h.tools[tool] || dag.dag < h.tools[tool]) h.tools[tool] = dag.dag;
    }
  }
  return uit;
}

/** Ruimt ruwe bestanden en uren op van net over de 30 dagen, en dagen van meer dan 25 maanden. */
export async function ruimOudeBestandenOp(store: GebruikStore, vandaag: string): Promise<{ ruw: number; dagen: number }> {
  // Ruwe events en uren: de dagen net over de grens (een paar extra, voor een gemiste nacht).
  let ruw = 0;
  for (let n = BEWAAR_RUW_DAGEN; n < BEWAAR_RUW_DAGEN + 10; n++) {
    const dag = dagPlus(vandaag, -n);
    const weg = [...(await store.lijst(`ruw/${dag}/`)), ...(await store.lijst(`uur/${dag}/`))].map((b) => b.pathname);
    await store.verwijder(weg);
    ruw += weg.length;
  }

  const grens = dagPlus(vandaag, -BEWAAR_DAGEN);
  const oudeDagen = (await store.lijst("dag/"))
    .map((b) => b.pathname)
    .filter((p) => (/^dag\/(\d{4}-\d{2}-\d{2})\.json$/.exec(p)?.[1] ?? "9999") < grens);
  await store.verwijder(oudeDagen);
  return { ruw, dagen: oudeDagen.length };
}

async function ruimOp(store: GebruikStore, vandaag: string): Promise<NonNullable<Verslag["opgeruimd"]>> {
  const { ruw, dagen } = await ruimOudeBestandenOp(store, vandaag);

  const grens = dagPlus(vandaag, -BEWAAR_DAGEN);
  const register = (await store.lees<GebruikersRegister>("gebruikers.json")) ?? {};
  const blijft = Object.fromEntries(Object.entries(register).filter(([, h]) => h.laatst >= grens));
  const gebruikers = Object.keys(register).length - Object.keys(blijft).length;
  if (gebruikers > 0) await store.schrijf("gebruikers.json", blijft);

  return { ruw, dagen, gebruikers };
}

export async function werkBij(
  store: GebruikStore,
  { nu = new Date(), terug = STANDAARD_TERUG, opruimen }: { nu?: Date; terug?: number; opruimen?: boolean } = {}
): Promise<Verslag> {
  const { dag: vandaag, uur: ditUur } = dagEnUur(nu);
  const dagen = Array.from({ length: terug + 1 }, (_, i) => dagPlus(vandaag, -terug + i));

  // Uren en dagen optellen, en het register bijwerken met de dagen die veranderden.
  const opgeteld = await telOpPerUurEnDag(store, GEBRUIK, dagen);
  if (opgeteld.dagen.length > 0) {
    let register = (await store.lees<GebruikersRegister>("gebruikers.json")) ?? {};
    for (const totaal of opgeteld.dagen) register = werkRegisterBij(register, totaal);
    await store.schrijf("gebruikers.json", register);
  }
  const gewijzigd = opgeteld.dagen.map((d) => d.dag);

  // Opruimen: één keer per nacht (de runs tussen 04.00 en 05.00 uur), of op verzoek.
  const opgeruimd = (opruimen ?? ditUur === "04") ? await ruimOp(store, vandaag) : null;

  const status: BijwerkStatus = { bijgewerktOp: nu.toISOString(), uren: opgeteld.uren.length, dagen: gewijzigd };
  await store.schrijf("status.json", status);

  return { uren: opgeteld.uren.map((t) => `${t.dag} ${t.uur}:00`), dagen: gewijzigd, opgeruimd };
}

/** Een lege dag, voor dagen zonder data. */
export function legeDag(dag: string): DagTotaal {
  return { dag, ...leegTotaal() };
}
