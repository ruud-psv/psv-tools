import { leesAantal } from "../maileon/dm-performance";
import { MaileonFout } from "../maileon/rapport";
import { codeerMailing, deltaCodeer, leesTijd, uniekOplopend } from "./codering";
import { PAGINA_GROOTTE, TijdOp, type EnqueteMaileon } from "./maileon";
import { BEWAARTERMIJN_DAGEN, PADEN, RUW_PREFIX, type Opslag } from "./opslag";
import type { EnqueteMailing, MailingMeta } from "./types";
import type { ZoekInvoer } from "./zoeken";
import { leesRapportPagina } from "./xml";

/**
 * Stap 2: de data ophalen, als achtergrondjob. Per aangevinkte mailing drie
 * rapporten (ontvangers, unieke clickers zonder anonieme clicks, afmeldingen)
 * en twee tellingen voor de dekking; daarna één keer alle afmeldingen sinds
 * de startdatum.
 *
 * Een mailing met 400.000 ontvangers is 400 pagina's: meer dan in één
 * serverless run past. Een run werkt daarom een paar minuten (`budgetMs`),
 * schrijft wat hij heeft als "deel" weg, onthoudt waar hij was (`Cursor`) en
 * de route start dan de volgende run (zie `lib/ringside/chain.ts`). Valt de
 * ketting weg, dan gaat "Hervat" verder waar hij was. Een mailing is klaar
 * zodra zijn meta-record (`staat.klaar[id]`) er is; afgeronde mailings
 * worden overgeslagen.
 */

export type Stroom = "ontvangers" | "klikken" | "afmeldingen";
export const STROMEN: Stroom[] = ["ontvangers", "klikken", "afmeldingen"];
export type Fase = Stroom | "afronden";

export interface StroomTelling {
  regels: number;
  metId: number;
  zonderId: number;
  anoniem: number;
  /** Aantal weggeschreven delen. */
  delen: number;
}

export interface Cursor {
  /** Een mailing-ID, of "totaal" voor alle afmeldingen sinds de startdatum. */
  doel: number | "totaal";
  fase: Fase;
  /** De volgende pagina die opgehaald moet worden (vanaf 1). */
  pagina: number;
  paginas: number | null;
  telling: StroomTelling;
  klaar: Partial<Record<Stroom, StroomTelling>>;
}

export type JobStatus = "leeg" | "bezig" | "klaar" | "gestopt" | "fout";

export interface JobStaat {
  versie: 1;
  status: JobStatus;
  /** Vanaf wanneer alle afmeldingen worden opgehaald. */
  startDatum: string | null;
  /** De mailings van deze job, in volgorde. */
  wachtrij: number[];
  /** De opgehaalde mailings met hun dekkingscijfers. */
  klaar: Record<string, MailingMeta>;
  cursor: Cursor | null;
  afmeldingenTotaal: { vanaf: string; aantal: number; opgehaaldOp: string } | null;
  gestartOp: string | null;
  /** Laatste teken van leven van een run. */
  bijgewerkt: string | null;
  lease: { id: string; tot: number } | null;
  runs: number;
  verzoeken: number;
  opnieuw: number;
  teVeel: number;
  fout: string | null;
  /** Sinds wanneer er ruwe data staat; na de bewaartermijn gaat die weg. */
  ruwVanaf: string | null;
}

export interface MailingsBestand {
  zoek: ZoekInvoer;
  gezochtOp: string;
  verstuurd: number;
  meldingen: string[];
  mailings: EnqueteMailing[];
}

export function legeJob(): JobStaat {
  return {
    versie: 1,
    status: "leeg",
    startDatum: null,
    wachtrij: [],
    klaar: {},
    cursor: null,
    afmeldingenTotaal: null,
    gestartOp: null,
    bijgewerkt: null,
    lease: null,
    runs: 0,
    verzoeken: 0,
    opnieuw: 0,
    teVeel: 0,
    fout: null,
    ruwVanaf: null,
  };
}

function nieuweTelling(): StroomTelling {
  return { regels: 0, metId: 0, zonderId: 0, anoniem: 0, delen: 0 };
}

function nieuweCursor(doel: number | "totaal"): Cursor {
  return { doel, fase: doel === "totaal" ? "afmeldingen" : "ontvangers", pagina: 1, paginas: null, telling: nieuweTelling(), klaar: {} };
}

export function heeftActieveRun(staat: JobStaat, nu = Date.now()): boolean {
  return Boolean(staat.lease && staat.lease.tot > nu);
}

/** Wat er nog moet gebeuren voor de aangevinkte mailings. */
export function nogTeDoen(staat: JobStaat): boolean {
  return staat.wachtrij.some((id) => !staat.klaar[id]) || !staat.afmeldingenTotaal;
}

/**
 * Een (nieuwe) job voor de aangevinkte mailings. Wat al is opgehaald blijft;
 * een half opgehaalde mailing gaat verder waar hij was.
 */
export function startJob(staat: JobStaat, bestand: MailingsBestand, nu: Date): JobStaat {
  const wachtrij = bestand.mailings.filter((m) => m.include).map((m) => m.mailingId);
  const startDatum = bestand.zoek.startDatum;
  const afmeldingenTotaal = staat.afmeldingenTotaal?.vanaf === startDatum ? staat.afmeldingenTotaal : null;
  const c = staat.cursor;
  const cursorGeldig = c && (c.doel === "totaal" ? !afmeldingenTotaal && staat.startDatum === startDatum : wachtrij.includes(c.doel) && !staat.klaar[c.doel]);
  const volgende: JobStaat = {
    ...staat,
    startDatum,
    wachtrij,
    afmeldingenTotaal,
    cursor: cursorGeldig ? c : null,
    gestartOp: nu.toISOString(),
    fout: null,
  };
  volgende.status = nogTeDoen(volgende) ? "bezig" : "klaar";
  return volgende;
}

export interface Voortgang {
  status: JobStatus;
  mailingsKlaar: number;
  mailingsTotaal: number;
  huidig: {
    /** 1-based: de hoeveelste mailing van de job. */
    nummer: number | null;
    doel: number | "totaal";
    fase: Fase;
    pagina: number;
    paginas: number | null;
  } | null;
  afmeldingenTotaal: JobStaat["afmeldingenTotaal"];
  gestartOp: string | null;
  bijgewerkt: string | null;
  loopt: boolean;
  /** Bezig, maar al een tijd geen teken van leven: de ketting is weggevallen. */
  vastgelopen: boolean;
  runs: number;
  verzoeken: number;
  opnieuw: number;
  teVeel: number;
  fout: string | null;
  ruwVanaf: string | null;
  wistOp: string | null;
}

const STIL_MS = 6 * 60_000;

export function voortgang(staat: JobStaat, nu = Date.now()): Voortgang {
  const mailingsKlaar = staat.wachtrij.filter((id) => staat.klaar[id]).length;
  const c = staat.cursor;
  const loopt = heeftActieveRun(staat, nu);
  const stil = staat.bijgewerkt ? nu - Date.parse(staat.bijgewerkt) > STIL_MS : true;
  return {
    status: staat.status,
    mailingsKlaar,
    mailingsTotaal: staat.wachtrij.length,
    huidig: c
      ? {
          nummer: c.doel === "totaal" ? null : staat.wachtrij.filter((id) => staat.klaar[id]).length + 1,
          doel: c.doel,
          fase: c.fase,
          pagina: Math.max(0, c.pagina - 1),
          paginas: c.paginas,
        }
      : null,
    afmeldingenTotaal: staat.afmeldingenTotaal,
    gestartOp: staat.gestartOp,
    bijgewerkt: staat.bijgewerkt,
    loopt,
    vastgelopen: staat.status === "bezig" && !loopt && stil,
    runs: staat.runs,
    verzoeken: staat.verzoeken,
    opnieuw: staat.opnieuw,
    teVeel: staat.teVeel,
    fout: staat.fout,
    ruwVanaf: staat.ruwVanaf,
    wistOp: staat.ruwVanaf ? new Date(Date.parse(staat.ruwVanaf) + BEWAARTERMIJN_DAGEN * 86_400_000).toISOString() : null,
  };
}

/* ---------- Een run ---------- */

function bron(c: Cursor, startDatum: string | null): { pad: string; params: [string, string][] } {
  if (c.doel === "totaal") {
    return { pad: "/reports/unsubscriptions", params: [["from_date", String(leesTijd(startDatum ?? ""))]] };
  }
  const id = String(c.doel);
  switch (c.fase) {
    case "ontvangers":
      return { pad: "/reports/recipients", params: [["mailing_id", id]] };
    case "klikken":
      return { pad: "/reports/clicks/unique", params: [["mailing_id", id], ["exclude_anonymous_clicks", "true"]] };
    default:
      return { pad: "/reports/unsubscriptions", params: [["mailing_id", id]] };
  }
}

interface Deel {
  ids: number[];
  /** Alleen bij ontvangers: ms sinds epoch, of null. */
  ts?: (number | null)[];
}

export interface RunOpties {
  api: EnqueteMaileon;
  opslag: Opslag;
  runId: string;
  /** Zolang mag de run werken; daarna slaat hij op en stopt. */
  budgetMs: number;
  nu?: () => number;
  /** Zoveel pagina's tegelijk. */
  gelijktijdig?: number;
  /** Na zoveel pagina's een deel wegschrijven. */
  paginasPerDeel?: number;
  /** Zo vaak kijken of iemand op Stop drukte. */
  stopElkeMs?: number;
}

export interface RunUitkomst {
  status: JobStatus | "bezet";
  meerWerk: boolean;
}

export async function isGestopt(opslag: Opslag): Promise<boolean> {
  return Boolean((await opslag.leesJson<{ gestopt?: boolean }>(PADEN.stop))?.gestopt);
}

export async function draaiRun(o: RunOpties): Promise<RunUitkomst> {
  const nu = o.nu ?? Date.now;
  const gelijktijdig = o.gelijktijdig ?? 4;
  const paginasPerDeel = o.paginasPerDeel ?? 50;
  const stopElkeMs = o.stopElkeMs ?? 20_000;
  const begin = nu();
  const deadline = begin + o.budgetMs;
  /** Ruimte aan het eind om op te slaan en af te ronden. */
  const marge = Math.min(20_000, o.budgetMs / 5);

  const staat = (await o.opslag.leesJson<JobStaat>(PADEN.job)) ?? legeJob();
  if (staat.status !== "bezig") return { status: staat.status, meerWerk: false };
  if (heeftActieveRun(staat, begin) && staat.lease!.id !== o.runId) return { status: "bezet", meerWerk: false };

  const basis = { verzoeken: staat.verzoeken, opnieuw: staat.opnieuw, teVeel: staat.teVeel };
  const bewaar = async () => {
    const t = o.api.telling();
    staat.verzoeken = basis.verzoeken + t.verzoeken;
    staat.opnieuw = basis.opnieuw + t.opnieuw;
    staat.teVeel = basis.teVeel + t.teVeel;
    staat.bijgewerkt = new Date(nu()).toISOString();
    await o.opslag.schrijfJson(PADEN.job, staat);
  };

  staat.lease = { id: o.runId, tot: deadline + 120_000 };
  staat.runs += 1;
  await bewaar();

  /** Haalt pagina's op tot een deel vol is, de stroom op is of de tijd. Geeft true als de stroom op is. */
  async function haalDeel(c: Cursor): Promise<boolean> {
    const { pad, params } = bron(c, staat.startDatum);
    const metTijd = c.fase === "ontvangers" && c.doel !== "totaal";
    const deel: Deel = { ids: [], ...(metTijd ? { ts: [] } : {}) };
    let opgehaald = 0;
    let klaar = false;
    let fout: unknown = null;

    while (!klaar && !fout && opgehaald < paginasPerDeel && nu() < deadline - marge) {
      const aantal = c.paginas === null ? 1 : Math.min(gelijktijdig, c.paginas - c.pagina + 1, paginasPerDeel - opgehaald);
      if (aantal <= 0) {
        klaar = true;
        break;
      }
      const nummers = Array.from({ length: aantal }, (_, i) => c.pagina + i);
      const uitkomsten = await Promise.allSettled(
        nummers.map((p) =>
          o.api.get(pad, [...params, ["page_index", String(p)], ["page_size", String(PAGINA_GROOTTE)]], { deadline: deadline - marge / 2 })
        )
      );
      // Alleen het aaneengesloten begin telt; de rest komt de volgende keer opnieuw.
      for (const u of uitkomsten) {
        if (u.status === "rejected") {
          fout = u.reason;
          break;
        }
        const regels = leesRapportPagina(u.value.xml);
        for (const r of regels) {
          c.telling.regels++;
          if (r.anoniem) c.telling.anoniem++;
          if (r.contactId === null) {
            c.telling.zonderId++;
            continue;
          }
          c.telling.metId++;
          deel.ids.push(r.contactId);
          if (deel.ts) {
            const t = leesTijd(r.tijd);
            deel.ts.push(Number.isNaN(t) ? null : t);
          }
        }
        const paginas = u.value.paginas ?? (u.value.items !== null ? Math.ceil(u.value.items / PAGINA_GROOTTE) : null);
        if (paginas !== null) c.paginas = paginas;
        c.pagina++;
        opgehaald++;
        if (regels.length === 0 || (c.paginas === null && regels.length < PAGINA_GROOTTE) || (c.paginas !== null && c.pagina > c.paginas)) {
          klaar = true;
          break;
        }
      }
    }

    if (deel.ids.length > 0) {
      await o.opslag.schrijfGz(PADEN.deel(c.doel, c.fase, c.telling.delen), deel);
      c.telling.delen++;
      staat.ruwVanaf ??= new Date(nu()).toISOString();
    }
    if (opgehaald > 0) await bewaar();
    if (fout) throw fout;
    if (!klaar && nu() >= deadline - marge) throw new TijdOp();
    return klaar;
  }

  async function leesDelen(doel: number | "totaal", stroom: Stroom, aantal: number): Promise<Deel[]> {
    const delen: Deel[] = [];
    for (let i = 0; i < aantal; i++) {
      const deel = await o.opslag.leesGz<Deel>(PADEN.deel(doel, stroom, i));
      if (!deel) throw new Error(`Deel ${i} van ${stroom} voor ${doel} ontbreekt in de opslag; wis de ruwe data en haal opnieuw op.`);
      delen.push(deel);
    }
    return delen;
  }

  async function telling(pad: string, params: [string, string][]): Promise<number | null> {
    try {
      return leesAantal((await o.api.get(pad, params, { deadline: deadline - marge / 2 })).xml);
    } catch (err) {
      if (err instanceof TijdOp) throw err;
      return null;
    }
  }

  async function rondAf(c: Cursor): Promise<void> {
    const klaarOp = new Date(nu()).toISOString();
    if (c.doel === "totaal") {
      const delen = await leesDelen("totaal", "afmeldingen", c.klaar.afmeldingen?.delen ?? 0);
      const ids = uniekOplopend(delen.flatMap((d) => d.ids));
      await o.opslag.schrijfGz(PADEN.afmeldingenTotaal, { v: 1, vanaf: staat.startDatum, ids: deltaCodeer(ids) });
      staat.afmeldingenTotaal = { vanaf: staat.startDatum ?? "", aantal: ids.length, opgehaaldOp: klaarOp };
    } else {
      const id = c.doel;
      const recipientsApiCount = await telling("/reports/recipients/count", [["mailing_id", String(id)]]);
      const uniqueClickersAll = await telling("/reports/clicks/unique/count", [
        ["mailing_id", String(id)],
        ["exclude_anonymous_clicks", "false"],
      ]);
      const ontvangers = await leesDelen(id, "ontvangers", c.klaar.ontvangers?.delen ?? 0);
      const klikken = await leesDelen(id, "klikken", c.klaar.klikken?.delen ?? 0);
      const afmeldingen = await leesDelen(id, "afmeldingen", c.klaar.afmeldingen?.delen ?? 0);
      const ruw = codeerMailing({
        mailingId: id,
        contacts: ontvangers.flatMap((d) => d.ids),
        ts: ontvangers.flatMap((d) => (d.ts ?? d.ids.map(() => null)).map((t) => (t === null ? NaN : t))),
        clicks: klikken.flatMap((d) => d.ids),
        unsubs: afmeldingen.flatMap((d) => d.ids),
      });
      await o.opslag.schrijfGz(PADEN.mailing(id), ruw);
      staat.ruwVanaf ??= klaarOp;
      const ontv = c.klaar.ontvangers ?? nieuweTelling();
      const klik = c.klaar.klikken ?? nieuweTelling();
      staat.klaar[String(id)] = {
        mailingId: id,
        recipientsApiCount,
        uniqueClickersAll,
        recipientsWithId: ruw.ontvangers.length,
        recipientsAnonymousFlag: ontv.anoniem,
        recipientsWithoutId: ontv.zonderId,
        clickersWithId: ruw.klikken.length,
        clickersWithoutId: klik.zonderId,
        unsubsWithId: ruw.afmeldingen.length,
        fetchedAt: klaarOp,
      };
    }
    staat.cursor = null;
    await bewaar();
    // Opruimen; mislukt dat, dan ruimt "Wis ruwe data" het later op.
    try {
      await o.opslag.verwijder(await o.opslag.lijst(PADEN.delenVan(c.doel)));
    } catch (err) {
      console.warn("[enquete-moeheid] delen niet opgeruimd:", err instanceof Error ? err.message : err);
    }
  }

  let laatsteStopCheck = begin;
  try {
    while (nu() < deadline - marge) {
      if (nu() - laatsteStopCheck >= stopElkeMs) {
        laatsteStopCheck = nu();
        if (await isGestopt(o.opslag)) {
          staat.status = "gestopt";
          break;
        }
      }
      if (!staat.cursor) {
        const volgende = staat.wachtrij.find((id) => !staat.klaar[id]);
        if (volgende !== undefined) staat.cursor = nieuweCursor(volgende);
        else if (!staat.afmeldingenTotaal) staat.cursor = nieuweCursor("totaal");
        else {
          staat.status = "klaar";
          break;
        }
      }
      const c = staat.cursor;
      if (c.fase === "afronden") {
        await rondAf(c);
        continue;
      }
      if (await haalDeel(c)) {
        c.klaar[c.fase] = c.telling;
        const i = STROMEN.indexOf(c.fase);
        c.fase = c.doel === "totaal" || i === STROMEN.length - 1 ? "afronden" : STROMEN[i + 1];
        c.pagina = 1;
        c.paginas = null;
        c.telling = nieuweTelling();
        await bewaar();
      }
    }
  } catch (err) {
    if (!(err instanceof TijdOp)) {
      staat.status = "fout";
      staat.fout = err instanceof MaileonFout || err instanceof Error ? err.message : String(err);
      console.error(`[enquete-moeheid] ophalen gestopt met een fout: ${staat.fout}`);
    }
  }

  staat.lease = null;
  await bewaar();
  return { status: staat.status, meerWerk: staat.status === "bezig" };
}

/* ---------- Ruwe data wissen ---------- */

export function isVerlopen(staat: JobStaat, nu = Date.now()): boolean {
  return Boolean(staat.ruwVanaf && nu - Date.parse(staat.ruwVanaf) > BEWAARTERMIJN_DAGEN * 86_400_000);
}

/**
 * Wist alle ruwe data (contact-ID's): opgehaalde mailings, delen,
 * afmeldingen en de tracking-lijst. De gevonden mailings, de keuzes en de
 * laatste uitkomst (alleen aggregaten) blijven staan.
 */
export async function wisRuweData(opslag: Opslag, staat: JobStaat): Promise<{ staat: JobStaat; bestanden: number }> {
  const paden = await opslag.lijst(RUW_PREFIX);
  await opslag.verwijder(paden);
  const leeg = legeJob();
  const nieuw: JobStaat = {
    ...leeg,
    startDatum: staat.startDatum,
    wachtrij: staat.wachtrij,
    runs: staat.runs,
    verzoeken: staat.verzoeken,
    opnieuw: staat.opnieuw,
    teVeel: staat.teVeel,
  };
  await opslag.schrijfJson(PADEN.job, nieuw);
  return { staat: nieuw, bestanden: paden.length };
}
