import { leesAantal, metLimiet } from "../maileon/dm-performance";
import { MaileonFout, leesMailings, type Mailing } from "../maileon/rapport";
import { leesTijd } from "./codering";
import { PAGINA_GROOTTE, type EnqueteMaileon } from "./maileon";
import { STANDAARD_TREFWOORDEN, type EnqueteMailing } from "./types";
import { leesTekst } from "./xml";

/**
 * Stap 1: de enquête- en onderzoeksmails zoeken. Twee bronnen:
 *
 * - alle verstuurde mailings (status done, archiving of archived), gematcht
 *   op naam, hier lokaal;
 * - het onderwerp-filter van Maileon, daarna lokaal opnieuw gecontroleerd.
 *
 * De lijst is om na te lopen: vooral "onderzoek" geeft valse treffers
 * (nieuwsbriefkoppen, "onderzoek stadionuitbreiding"). Wat de gebruiker eerder
 * uitvinkte, blijft uitgevinkt als hij opnieuw zoekt.
 */

export { STANDAARD_START, STANDAARD_TREFWOORDEN } from "./types";
export const MAILING_STATES = ["done", "archiving", "archived"];
const VELDEN = ["name", "type", "state", "scheduleTime"];
const MAX_PAGINAS = 50;
const GELIJKTIJDIG = 5;
const DAG = /^\d{4}-\d{2}-\d{2}$/;

/** JJJJ-MM-DD én een bestaande dag (geen 31 februari). */
function isDag(waarde: string): boolean {
  const t = leesTijd(waarde);
  return DAG.test(waarde) && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === waarde;
}

/** Accent- en hoofdletterongevoelig: "Enquête" wordt "enquete". */
export function normaliseer(tekst: string): string {
  return (tekst ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function matcht(tekst: string, trefwoorden: string[]): boolean {
  const t = normaliseer(tekst);
  return trefwoorden.some((kw) => kw && t.includes(normaliseer(kw)));
}

/** Trefwoorden uit invoer: komma's, puntkomma's of regels; genormaliseerd en uniek. */
export function leesTrefwoorden(invoer: unknown): string[] {
  const lijst = Array.isArray(invoer) ? invoer.map(String) : String(invoer ?? "").split(/[,;\n]+/);
  const uit = [...new Set(lijst.map((w) => normaliseer(w).trim()).filter((w) => w.length >= 3))];
  return uit.length ? uit.slice(0, 20) : [...STANDAARD_TREFWOORDEN];
}

/** Woorden die in het Nederlands vaak mét accent geschreven worden. */
const ACCENTEN: Record<string, string[]> = { enquete: ["enquête"], enquetes: ["enquêtes"], idee: ["idée"] };

/**
 * Zoektermen voor het onderwerp-filter van Maileon. Of dat filter hoofdletters
 * en accenten negeert, is niet bekend; daarom ruim (zoals in de referentie).
 */
export function zoekvarianten(trefwoord: string): string[] {
  const basis = [trefwoord, ...(ACCENTEN[normaliseer(trefwoord)] ?? [])];
  const uit = new Set<string>();
  for (const b of basis) {
    uit.add(b.toLowerCase());
    uit.add(b.charAt(0).toUpperCase() + b.slice(1).toLowerCase());
    uit.add(b.toUpperCase());
  }
  return [...uit];
}

export interface ZoekInvoer {
  startDatum: string;
  eindDatum: string | null;
  trefwoorden: string[];
}

export function controleerZoekInvoer(invoer: unknown): ZoekInvoer | string {
  const i = (invoer && typeof invoer === "object" ? invoer : {}) as Record<string, unknown>;
  const start = typeof i.startDatum === "string" ? i.startDatum.trim() : "";
  const eind = typeof i.eindDatum === "string" ? i.eindDatum.trim() : "";
  if (!isDag(start)) return "Vul een geldige startdatum in (JJJJ-MM-DD).";
  if (eind && !isDag(eind)) return "De einddatum is geen geldige datum.";
  if (eind && eind < start) return "De einddatum ligt vóór de startdatum.";
  return { startDatum: start, eindDatum: eind || null, trefwoorden: leesTrefwoorden(i.trefwoorden) };
}

/** Binnen de periode? Start telt mee, de einddatum ook (de hele dag). Zonder datum: ja. */
export function inPeriode(scheduleTime: string, invoer: Pick<ZoekInvoer, "startDatum" | "eindDatum">): boolean {
  const t = leesTijd(scheduleTime);
  if (Number.isNaN(t)) return true;
  if (t < leesTijd(invoer.startDatum)) return false;
  if (invoer.eindDatum && t >= leesTijd(invoer.eindDatum) + 86_400_000) return false;
  return true;
}

async function allePaginas(api: EnqueteMaileon, pad: string, params: [string, string][]): Promise<Mailing[]> {
  const uit: Mailing[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const antwoord = await api.get(pad, [...params, ["page_index", String(pagina)], ["page_size", String(PAGINA_GROOTTE)]]);
    const deel = leesMailings(antwoord.xml);
    uit.push(...deel);
    if (deel.length < PAGINA_GROOTTE || (antwoord.paginas !== null && pagina >= antwoord.paginas)) break;
  }
  return uit;
}

const veldParams = (): [string, string][] => VELDEN.map((v) => ["fields", v] as [string, string]);

/** Het onderwerp van een mailing. Eerst `/contents/subject` (waar PSV Tools het ook zet), dan `/subject`. */
export function onderwerpLezer(api: EnqueteMaileon): (id: number) => Promise<string> {
  let pad: ((id: number) => string) | null = null;
  const paden = [(id: number) => `/mailings/${id}/contents/subject`, (id: number) => `/mailings/${id}/subject`];
  return async (id) => {
    if (pad) return leesTekst((await api.get(pad(id), [])).xml);
    let laatste: unknown = null;
    for (const p of paden) {
      try {
        const tekst = leesTekst((await api.get(p(id), [])).xml);
        pad = p;
        return tekst;
      } catch (err) {
        laatste = err;
        if (!(err instanceof MaileonFout) || ![400, 404, 405].includes(err.status)) throw err;
      }
    }
    throw laatste;
  };
}

export interface ZoekUitkomst {
  mailings: EnqueteMailing[];
  verstuurd: number;
  treffersNaam: number;
  treffersOnderwerp: number;
  meldingen: string[];
}

export async function zoekMailings(api: EnqueteMaileon, invoer: ZoekInvoer, vorige: EnqueteMailing[] = []): Promise<ZoekUitkomst> {
  const meldingen: string[] = [];

  // Alle verstuurde mailings. Kent Maileon het states-filter niet, dan op verzendmoment.
  let alle: Mailing[];
  try {
    alle = await allePaginas(api, "/mailings/filter/states", [...MAILING_STATES.map((s) => ["states", s] as [string, string]), ...veldParams()]);
  } catch (err) {
    if (!(err instanceof MaileonFout) || ![400, 404, 405].includes(err.status)) throw err;
    meldingen.push(`Het states-filter van Maileon werkte niet (${err.message}); gezocht op verzendmoment. Mailings zonder verzenddatum ontbreken daardoor.`);
    alle = await allePaginas(api, "/mailings/filter/scheduletime", [
      ["scheduleTime", `${invoer.startDatum} 00:00:00`],
      ["beforeSchedulingTime", "false"],
      ...veldParams(),
    ]);
  }
  const perId = new Map<number, Mailing>();
  for (const m of alle) if (MAILING_STATES.includes(m.status) || !m.status) perId.set(m.id, m);

  // Onderwerp via de API. Lukt dat niet, dan alleen op naam (en dat zeggen we).
  const onderwerpTreffers = new Set<number>();
  try {
    for (const trefwoord of invoer.trefwoorden) {
      for (const term of zoekvarianten(trefwoord)) {
        const hits = await allePaginas(api, "/mailings/filter/subject", [["subject", term], ["subjectOp", "contains"], ...veldParams()]);
        for (const m of hits) if (perId.has(m.id)) onderwerpTreffers.add(m.id);
      }
    }
  } catch (err) {
    if (!(err instanceof MaileonFout)) throw err;
    meldingen.push(`Zoeken op onderwerp via de API lukte niet (${err.message}). Alleen op naam gezocht.`);
  }
  const naamTreffers = new Set([...perId.values()].filter((m) => matcht(m.naam, invoer.trefwoorden)).map((m) => m.id));

  const kandidaten = [...new Set([...onderwerpTreffers, ...naamTreffers])]
    .map((id) => perId.get(id)!)
    .filter((m) => inPeriode(m.verzonden, invoer));

  const onderwerp = onderwerpLezer(api);
  const eerder = new Map(vorige.map((m) => [m.mailingId, m.include]));
  let onderwerpFouten = 0;
  let telFouten = 0;
  const gevonden = await metLimiet(kandidaten, GELIJKTIJDIG, async (m): Promise<EnqueteMailing | null> => {
    let subject = "";
    try {
      subject = await onderwerp(m.id);
    } catch {
      onderwerpFouten++;
    }
    const matchName = matcht(m.naam, invoer.trefwoorden);
    const matchSubject = matcht(subject, invoer.trefwoorden);
    // Een API-treffer waarvan het onderwerp niet te lezen was, laten we staan: de gebruiker beslist.
    if (!matchName && !matchSubject && !(subject === "" && onderwerpTreffers.has(m.id))) return null;
    let recipients: number | null = null;
    try {
      recipients = leesAantal((await api.get("/reports/recipients/count", [["mailing_id", String(m.id)]])).xml);
    } catch {
      telFouten++;
    }
    return {
      mailingId: m.id,
      scheduleTime: m.verzonden,
      datumOnbekend: Number.isNaN(leesTijd(m.verzonden)),
      type: m.type,
      state: m.status,
      name: m.naam,
      subject,
      matchName,
      matchSubject: matchSubject || (subject === "" && onderwerpTreffers.has(m.id)),
      recipients,
      include: eerder.get(m.id) ?? true,
    };
  });
  if (onderwerpFouten) meldingen.push(`Van ${onderwerpFouten} mailings was het onderwerp niet te lezen.`);
  if (telFouten) meldingen.push(`Van ${telFouten} mailings gaf Maileon het aantal ontvangers niet.`);

  const mailings = gevonden.filter((m): m is EnqueteMailing => m !== null).sort(sorteerMailings);
  return {
    mailings,
    verstuurd: perId.size,
    treffersNaam: mailings.filter((m) => m.matchName).length,
    treffersOnderwerp: mailings.filter((m) => m.matchSubject).length,
    meldingen,
  };
}

/** Op datum, oudste eerst; zonder datum achteraan. */
export function sorteerMailings(a: EnqueteMailing, b: EnqueteMailing): number {
  if (a.datumOnbekend !== b.datumOnbekend) return a.datumOnbekend ? 1 : -1;
  return a.scheduleTime.localeCompare(b.scheduleTime) || a.mailingId - b.mailingId;
}
