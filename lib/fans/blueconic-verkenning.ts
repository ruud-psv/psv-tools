/**
 * Verkenning van BlueConic voor de verdieping op Active & Engaged Fans: staat
 * er ergens via welk platform een fan inlogde (de PSV-app, PSV Play, de
 * FANstore, Playable)? Tools leest voor de telling alleen het SSO-id en de
 * meest recente logindatum. Deze verkenning zoekt verder, in:
 *
 * - de **segmenten** (`GET /segments`), met hun aantal profielen;
 * - de **eigenschappen** (`GET /profileProperties`);
 * - de **soorten timeline-events** (`GET /timelineEventTypes`), als de
 *   applicatie die mag lezen;
 * - een **steekproef** uit het fansegment: hoe vol is elke gevonden
 *   eigenschap, en wat staat erin.
 *
 * Geen persoonsgegevens. Van een eigenschap alleen hoe vaak hij gevuld is, van
 * datums de verdeling per maand, en de waarden zelf alleen als het er weinig
 * zijn die elk bij minstens vijf profielen voorkomen (zoals platformnamen).
 * Het SSO-id en eigenschappen als naam of e-mail worden niet opgevraagd.
 */

import {
  dagUitWaarde,
  eigenschappenVoor,
  isObject,
  leesProfielPagina,
  lijst,
  profielVraag,
  tekst,
  type BlueconicApi,
  type BlueconicConfig,
  type RuwProfiel,
} from "./blueconic";

/** Woorden die op inloggen of een platform wijzen, in kleine letters zonder leestekens. */
const TREFWOORDEN = [
  /ingelogd/,
  /inlog/,
  /log ?in/,
  /\bsso/,
  /mijn ?psv/,
  /\bapp\b/,
  /\bplay\b/,
  /fan ?store/,
  /playable/,
  /platform/,
  /kanaal/,
  /channel/,
  /touchpoint/,
  /\bclient/,
  /apparaat/,
  /device/,
  /account/,
  /registr/,
];

/** Eigenschappen die over een persoon gaan: die vraagt de verkenning niet op. */
const PERSOONLIJK = /e ?mail|naam|\bname\b|adres|address|telefoon|phone|mobiel|geboorte|birth|postcode|\bzip\b|iban|wachtwoord|password/;

/** Een waarde tonen kan alleen als er niet meer dan zoveel verschillende zijn ... */
export const MAX_VERSCHILLEND = 30;
/** ... en alleen de waarden die bij minstens zoveel profielen voorkomen. */
export const MIN_PROFIELEN = 5;
const MAX_LENGTE = 60;
/** Eigenschappen per vraag om profielen, zodat de URL niet te lang wordt. */
const PER_VRAAG = 15;
const MAX_EIGENSCHAPPEN_STEEKPROEF = 60;
export const STANDAARD_STEEKPROEF = 2_000;

/** Kleine letters, zonder accenten; `_`, `-` en haken worden spaties. */
export function plat(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_\-[\]().:/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isRelevant(...teksten: (string | null | undefined)[]): boolean {
  return teksten.some((t) => t && TREFWOORDEN.some((r) => r.test(plat(t))));
}

export function isPersoonlijk(...teksten: (string | null | undefined)[]): boolean {
  return teksten.some((t) => t && PERSOONLIJK.test(plat(t)));
}

/** Welke sleutels een object uit BlueConic heeft: zo is de vorm te zien zonder de inhoud. */
function velden(item: unknown): string[] {
  return isObject(item) ? Object.keys(item).sort() : [];
}

/* ---------- Segmenten ---------- */

export interface VerkendSegment {
  id: string;
  naam: string;
  profielen: number | null;
  omschrijving: string | null;
}

export function leesSegment(s: unknown): VerkendSegment | null {
  if (!isObject(s)) return null;
  const id = tekst(s.id);
  if (!id) return null;
  return {
    id,
    naam: tekst(s.name) ?? id,
    profielen: typeof s.profileCount === "number" ? s.profileCount : null,
    omschrijving: tekst(s.description)?.slice(0, 300) || null,
  };
}

export async function alleSegmenten(api: BlueconicApi): Promise<{ segmenten: VerkendSegment[]; velden: string[] }> {
  const perPagina = 100;
  const segmenten: VerkendSegment[] = [];
  let vorm: string[] = [];
  for (let start = 0; start < 20_000; start += perPagina) {
    const body = await api.get("/segments", [["startIndex", String(start)], ["count", String(perPagina)]]);
    const deel = lijst(body, ["segments", "items", "data", "results"]);
    if (!vorm.length && deel.length) vorm = velden(deel[0]);
    for (const s of deel) {
      const seg = leesSegment(s);
      if (seg) segmenten.push(seg);
    }
    if (deel.length < perPagina) break;
  }
  return { segmenten, velden: vorm };
}

/* ---------- Eigenschappen ---------- */

export interface VerkendeEigenschap {
  id: string;
  naam: string;
  /** Wat BlueConic verder over de eigenschap zegt (soort, PII, omschrijving), als het dat geeft. */
  meer: Record<string, unknown>;
}

const MEER = ["type", "dataType", "valueType", "pii", "isPII", "privacyLevel", "merge", "mergeStrategy", "description", "labels", "tags"];

export function leesEigenschappen(body: unknown): { eigenschappen: VerkendeEigenschap[]; velden: string[] } {
  const ruw = lijst(body, ["profileProperties", "properties", "items", "data", "results"]);
  const eigenschappen = ruw.flatMap((p): VerkendeEigenschap[] => {
    if (!isObject(p)) return [];
    const id = tekst(p.id);
    if (!id) return [];
    const meer: Record<string, unknown> = {};
    for (const k of MEER) {
      const v = p[k];
      if (v == null || v === "") continue;
      meer[k] = typeof v === "string" ? v.slice(0, 300) : v;
    }
    return [{ id, naam: tekst(p.name ?? p.label) ?? id, meer }];
  });
  return { eigenschappen, velden: velden(ruw[0]) };
}

/* ---------- Timeline-events ---------- */

export interface VerkendEvent {
  id: string;
  naam: string;
  relevant: boolean;
  /** De eigenschappen van het event: alleen id en naam. */
  eigenschappen: { id: string; naam: string }[];
}

export function leesEventSoorten(body: unknown): { soorten: VerkendEvent[]; velden: string[] } {
  const ruw = lijst(body, ["timelineEventTypes", "eventTypes", "items", "data", "results"]);
  const soorten = ruw.flatMap((e): VerkendEvent[] => {
    if (!isObject(e)) return [];
    const id = tekst(e.id);
    if (!id) return [];
    const naam = tekst(e.name ?? e.label) ?? id;
    const props = lijst(e.properties ?? e.fields ?? e.schema, ["properties", "fields"]).flatMap((p) => {
      if (!isObject(p)) return [];
      const pid = tekst(p.id ?? p.name);
      return pid ? [{ id: pid, naam: tekst(p.name ?? p.label) ?? pid }] : [];
    });
    return [{ id, naam, relevant: isRelevant(id, naam, ...props.map((p) => p.naam)), eigenschappen: props }];
  });
  return { soorten, velden: velden(ruw[0]) };
}

/* ---------- Steekproef ---------- */

export interface EigenschapVulling {
  id: string;
  naam: string;
  /** Profielen in de steekproef, en hoeveel daarvan deze eigenschap gevuld hebben. */
  van: number;
  gevuld: number;
  /** Profielen met meer dan één waarde. */
  meerdere: number;
  soort: "datum" | "getal" | "tekst" | "leeg";
  verschillend: number;
  /** Bij datums: per maand hoeveel profielen hun laatste datum daar hebben, en hoeveel sinds het begin van het seizoen. */
  perMaand?: Record<string, number>;
  sindsSeizoen?: number;
  /** Bij weinig verschillende waarden: die waarden, met hoeveel profielen. */
  waarden?: { waarde: string; profielen: number }[];
  /** Profielen met een waarde die te weinig voorkomt om te tonen. */
  overig?: number;
  gemiddelde?: number;
  /** Waarom de waarden er niet staan. */
  verborgen?: string;
}

const IS_DATUM = /^(\d{11,14}|\d{4}-\d{2}-\d{2}([T ][\d:.]+)?(Z|[+-]\d{2}:?\d{2})?)$/;
const IS_GETAL = /^-?\d+(\.\d+)?$/;
const LIJKT_MAIL = /@/;
const LIJKT_ID = /^[0-9a-f-]{16,}$/i;

/**
 * Wat er in één eigenschap staat, over de profielen van de steekproef. Waarden
 * alleen als er hooguit `MAX_VERSCHILLEND` zijn, en alleen die bij minstens
 * `MIN_PROFIELEN` profielen voorkomen; de rest telt als `overig`.
 */
export function vatSamen(id: string, naam: string, profielen: RuwProfiel[], seizoenStart: string): EigenschapVulling {
  const perProfiel = profielen.map((p) => (p.eigenschappen.get(id) ?? []).map((w) => w.trim()).filter(Boolean));
  const gevuld = perProfiel.filter((w) => w.length > 0);
  const alle = gevuld.flat();
  const uit: EigenschapVulling = {
    id,
    naam,
    van: profielen.length,
    gevuld: gevuld.length,
    meerdere: gevuld.filter((w) => w.length > 1).length,
    soort: "leeg",
    verschillend: new Set(alle).size,
  };
  if (!alle.length) return uit;

  const datums = alle.filter((w) => IS_DATUM.test(w) && dagUitWaarde(w));
  if (datums.length >= alle.length * 0.9) {
    uit.soort = "datum";
    const perMaand: Record<string, number> = {};
    let sinds = 0;
    for (const w of gevuld) {
      const dagen = w.map((x) => dagUitWaarde(x)).filter((d): d is string => Boolean(d));
      if (!dagen.length) continue;
      const laatste = dagen.sort().at(-1)!;
      const maand = laatste.slice(0, 7);
      perMaand[maand] = (perMaand[maand] ?? 0) + 1;
      if (laatste >= seizoenStart) sinds++;
    }
    uit.perMaand = Object.fromEntries(Object.entries(perMaand).sort(([a], [b]) => (a < b ? -1 : 1)));
    uit.sindsSeizoen = sinds;
    return uit;
  }

  const getallen = alle.every((w) => IS_GETAL.test(w));
  uit.soort = getallen ? "getal" : "tekst";
  if (getallen) uit.gemiddelde = Math.round((alle.reduce((s, w) => s + Number(w), 0) / alle.length) * 100) / 100;

  if (uit.verschillend > MAX_VERSCHILLEND) {
    uit.verborgen = `meer dan ${MAX_VERSCHILLEND} verschillende waarden`;
    return uit;
  }
  if (alle.some((w) => LIJKT_MAIL.test(w))) {
    uit.verborgen = "lijkt op e-mailadressen";
    return uit;
  }
  // Per waarde het aantal profielen dat hem heeft (een profiel telt per waarde één keer).
  const tel = new Map<string, number>();
  for (const w of gevuld) for (const x of new Set(w)) tel.set(x, (tel.get(x) ?? 0) + 1);
  const waarden: { waarde: string; profielen: number }[] = [];
  let overig = 0;
  for (const [waarde, n] of tel) {
    if (n >= MIN_PROFIELEN && waarde.length <= MAX_LENGTE && !LIJKT_ID.test(waarde)) waarden.push({ waarde, profielen: n });
    else overig += n;
  }
  uit.waarden = waarden.sort((a, b) => b.profielen - a.profielen || a.waarde.localeCompare(b.waarde));
  if (overig) uit.overig = overig;
  return uit;
}

export interface Steekproef {
  segmentId: string;
  /** Het SSO-id: niet opgevraagd. */
  ssoEigenschap: string | null;
  overgeslagen: { id: string; naam: string; reden: string }[];
  eigenschappen: (EigenschapVulling | { id: string; naam: string; fout: string })[];
}

/**
 * Een steekproef uit het segment met de gegeven eigenschappen, in groepjes van
 * `PER_VRAAG` per vraag. Elke vraag begint bij het begin van het segment.
 */
export async function steekproef(
  api: BlueconicApi,
  config: BlueconicConfig,
  eigenschappen: VerkendeEigenschap[],
  opties: { seizoenStart: string; aantal?: number }
): Promise<Steekproef> {
  let sso: string | null = null;
  try {
    sso = (await eigenschappenVoor(api, config)).sso;
  } catch {
    // Dan op naam hieronder.
  }
  const overgeslagen: Steekproef["overgeslagen"] = [];
  const vragen: VerkendeEigenschap[] = [];
  for (const e of eigenschappen) {
    if (e.id === sso || ["ssoid", "sso id"].includes(plat(e.naam)) || plat(e.id) === "sso id") overgeslagen.push({ id: e.id, naam: e.naam, reden: "SSO-id" });
    else if (isPersoonlijk(e.id, e.naam)) overgeslagen.push({ id: e.id, naam: e.naam, reden: "persoonsgegeven" });
    else if (vragen.length >= MAX_EIGENSCHAPPEN_STEEKPROEF) overgeslagen.push({ id: e.id, naam: e.naam, reden: "te veel eigenschappen voor één steekproef" });
    else vragen.push(e);
  }

  const uit: Steekproef["eigenschappen"] = [];
  for (let i = 0; i < vragen.length; i += PER_VRAAG) {
    const groep = vragen.slice(i, i + PER_VRAAG);
    try {
      const vraag = profielVraag(config.segmentId, groep.map((e) => e.id), "*", opties.aantal ?? STANDAARD_STEEKPROEF);
      const pagina = leesProfielPagina(await api.get(vraag.pad, vraag.params));
      for (const e of groep) uit.push(vatSamen(e.id, e.naam, pagina.profielen, opties.seizoenStart));
    } catch (err) {
      const fout = err instanceof Error ? err.message : String(err);
      for (const e of groep) uit.push({ id: e.id, naam: e.naam, fout });
    }
  }
  return { segmentId: config.segmentId, ssoEigenschap: sso, overgeslagen, eigenschappen: uit };
}

/* ---------- Alles samen ---------- */

type OfFout<T> = T | { fout: string };

export interface Verkenning {
  segmenten: OfFout<{ totaal: number; relevant: VerkendSegment[]; alleNamen: string[]; velden: string[] }>;
  eigenschappen: OfFout<{ totaal: number; relevant: VerkendeEigenschap[]; velden: string[] }>;
  timeline: OfFout<{ totaal: number; relevant: VerkendEvent[]; alleNamen: string[]; velden: string[] }>;
  steekproef: OfFout<Steekproef>;
}

function fout(err: unknown): { fout: string } {
  return { fout: err instanceof Error ? err.message : String(err) };
}

export async function verkenBlueconic(
  api: BlueconicApi,
  config: BlueconicConfig,
  opties: { seizoenStart: string; aantal?: number }
): Promise<Verkenning> {
  const uit: Verkenning = { segmenten: { fout: "niet gelezen" }, eigenschappen: { fout: "niet gelezen" }, timeline: { fout: "niet gelezen" }, steekproef: { fout: "niet gelezen" } };

  try {
    const { segmenten, velden: vorm } = await alleSegmenten(api);
    uit.segmenten = {
      totaal: segmenten.length,
      relevant: segmenten.filter((s) => isRelevant(s.naam, s.omschrijving)).sort((a, b) => (b.profielen ?? -1) - (a.profielen ?? -1)),
      alleNamen: segmenten.map((s) => s.naam).sort((a, b) => a.localeCompare(b)),
      velden: vorm,
    };
  } catch (err) {
    uit.segmenten = fout(err);
  }

  let relevanteEigenschappen: VerkendeEigenschap[] = [];
  try {
    const { eigenschappen, velden: vorm } = leesEigenschappen(await api.get("/profileProperties", [["count", "10000"]]));
    relevanteEigenschappen = eigenschappen.filter((e) => isRelevant(e.id, e.naam, tekst(e.meer.description)));
    uit.eigenschappen = { totaal: eigenschappen.length, relevant: relevanteEigenschappen, velden: vorm };
  } catch (err) {
    uit.eigenschappen = fout(err);
  }

  try {
    const { soorten, velden: vorm } = leesEventSoorten(await api.get("/timelineEventTypes", [["count", "1000"]]));
    uit.timeline = {
      totaal: soorten.length,
      relevant: soorten.filter((s) => s.relevant),
      alleNamen: soorten.map((s) => s.naam).sort((a, b) => a.localeCompare(b)),
      velden: vorm,
    };
  } catch (err) {
    uit.timeline = fout(err);
  }

  if (relevanteEigenschappen.length) {
    try {
      uit.steekproef = await steekproef(api, config, relevanteEigenschappen, opties);
    } catch (err) {
      uit.steekproef = fout(err);
    }
  } else {
    uit.steekproef = { fout: "Geen eigenschappen gevonden om te bekijken." };
  }
  return uit;
}
