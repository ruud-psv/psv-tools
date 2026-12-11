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
 */

/** Ruwe events en uurtotalen bewaren we zo lang. */
export const BEWAAR_RUW_DAGEN = 30;
/** Dagtotalen en het register: 25 maanden, om een jaar met het vorige te vergelijken. */
export const BEWAAR_DAGEN = 761;
/** Zoveel dagen terug kijkt een gewone run of er iets op te tellen is. */
export const STANDAARD_TERUG = 2;

export interface UurBestand {
  dag: string;
  uur: string;
  /** Uit zoveel ruwe bestanden is dit uur opgeteld. */
  bronnen: number;
  totaal: Totaal;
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

async function telUurOp(store: GebruikStore, dag: string, uur: string, paden: string[]): Promise<UurBestand> {
  const batches = await leesVeel<RuwBatch>(store, paden);
  const events: GebruikEvent[] = batches.flatMap((b) => (Array.isArray(b?.events) ? b.events : []));
  return { dag, uur, bronnen: paden.length, totaal: telOp(events) };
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

async function bouwDag(store: GebruikStore, dag: string): Promise<DagTotaal> {
  const perUur = uurBestandenPerUur((await store.lijst(`uur/${dag}/`)).map((b) => b.pathname));
  const bestanden = await leesVeel<UurBestand>(store, [...perUur.values()].map((u) => u.pathname));
  const totaal = voegAllesSamen(bestanden.filter((b): b is UurBestand => b !== null).map((b) => b.totaal));
  return { dag, ...totaal };
}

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

async function ruimOp(store: GebruikStore, vandaag: string): Promise<NonNullable<Verslag["opgeruimd"]>> {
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

  const register = (await store.lees<GebruikersRegister>("gebruikers.json")) ?? {};
  const blijft = Object.fromEntries(Object.entries(register).filter(([, h]) => h.laatst >= grens));
  const gebruikers = Object.keys(register).length - Object.keys(blijft).length;
  if (gebruikers > 0) await store.schrijf("gebruikers.json", blijft);

  return { ruw, dagen: oudeDagen.length, gebruikers };
}

export async function werkBij(
  store: GebruikStore,
  { nu = new Date(), terug = STANDAARD_TERUG, opruimen }: { nu?: Date; terug?: number; opruimen?: boolean } = {}
): Promise<Verslag> {
  const { dag: vandaag, uur: ditUur } = dagEnUur(nu);
  const dagen = Array.from({ length: terug + 1 }, (_, i) => dagPlus(vandaag, -terug + i));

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
    await store.schrijf(`uur/${dag}/${uur}-${paden.length}.json`, await telUurOp(store, dag, uur, paden));
    const oud = uurBestanden.filter((p) => p.startsWith(`uur/${dag}/${uur}-`) && p !== `uur/${dag}/${uur}-${paden.length}.json`);
    await store.verwijder(oud);
  }

  // De dagen met een gewijzigd uur opnieuw opbouwen, en het register bijwerken.
  const gewijzigd = [...new Set(teDoen.map((t) => t.dag))].sort();
  if (gewijzigd.length > 0) {
    let register = (await store.lees<GebruikersRegister>("gebruikers.json")) ?? {};
    for (const dag of gewijzigd) {
      const totaal = await bouwDag(store, dag);
      await store.schrijf(`dag/${dag}.json`, totaal);
      register = werkRegisterBij(register, totaal);
    }
    await store.schrijf("gebruikers.json", register);
  }

  // Opruimen: één keer per nacht (de runs tussen 04.00 en 05.00 uur), of op verzoek.
  const opgeruimd = (opruimen ?? ditUur === "04") ? await ruimOp(store, vandaag) : null;

  const status: BijwerkStatus = { bijgewerktOp: nu.toISOString(), uren: teDoen.length, dagen: gewijzigd };
  await store.schrijf("status.json", status);

  return { uren: teDoen.map((t) => `${t.dag} ${t.uur}:00`), dagen: gewijzigd, opgeruimd };
}

/** Een lege dag, voor dagen zonder data. */
export function legeDag(dag: string): DagTotaal {
  return { dag, ...leegTotaal() };
}
