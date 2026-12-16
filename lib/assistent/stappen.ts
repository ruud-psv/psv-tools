import type { GesprekStap, StapSoort, StapVeld } from "../kennisbank-gesprekken";
import type { ChatTool } from "./toegang";

/**
 * De zoekstappen onder een antwoord van de assistent: wat er is opgezocht,
 * waar (een pagina van PSV Tools, een externe bron, een vaardigheid), met
 * welke invoer en wat het opleverde. Puur, zodat de route, de chat en de
 * tests dezelfde regels gebruiken.
 *
 * Wat een stap opleverde is een korte samenvatting zonder de inhoud zelf
 * ("142 rijen", "Niets gevonden"): stappen worden bij het gesprek bewaard, dus
 * er komen geen namen of vrije tekst uit de data in.
 */

export const NIETS_GEVONDEN = "Niets gevonden";

export const SOORT_LABEL: Record<StapSoort, string> = {
  pagina: "PSV Tools",
  extern: "Extern",
  vaardigheid: "Vaardigheid",
  actie: "Actie",
};

const SOORTEN = Object.keys(SOORT_LABEL) as StapSoort[];

const MAX_VELDEN = 8;
const MAX_WAARDE = 80;
const MAX_INVOER = 400;
const MAX_MELDING = 300;
const MAX_WAAROM = 240;
const MAX_UITKOMST = 60;

const DAG = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const nl = new Intl.NumberFormat("nl-NL");

export function kort(tekst: string, max: number): string {
  return tekst.length > max ? `${tekst.slice(0, max - 1)}…` : tekst;
}

function isObject(waarde: unknown): waarde is Record<string, unknown> {
  return !!waarde && typeof waarde === "object" && !Array.isArray(waarde);
}

/** "vergelijk_van" wordt "Vergelijk van", "sorteerOp" wordt "Sorteer op". */
export function veldNaam(naam: string): string {
  const woorden = naam
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return woorden ? woorden[0].toUpperCase() + woorden.slice(1) : naam;
}

/** Een waarde uit de invoer als korte tekst: datums als "1 okt 2026", id's afgekort. */
export function waardeTekst(waarde: unknown, diepte = 0): string {
  if (typeof waarde === "string") {
    const t = waarde.trim();
    const dag = DAG.exec(t);
    if (dag && Number(dag[2]) >= 1 && Number(dag[2]) <= 12) return `${Number(dag[3])} ${MAANDEN[Number(dag[2]) - 1]} ${dag[1]}`;
    if (UUID.test(t)) return `${t.slice(0, 8)}…`;
    return t;
  }
  if (typeof waarde === "number") return nl.format(waarde);
  if (typeof waarde === "boolean") return waarde ? "ja" : "nee";
  if (Array.isArray(waarde)) return waarde.map((w) => waardeTekst(w, diepte + 1)).filter(Boolean).join(", ");
  if (isObject(waarde)) {
    if (diepte > 2) return JSON.stringify(waarde);
    return Object.entries(waarde)
      .filter(([, w]) => w !== undefined && w !== null && w !== "")
      .map(([k, w]) => `${k}: ${waardeTekst(w, diepte + 1)}`)
      .join(", ");
  }
  return "";
}

/** De invoer van een aanroep in gewone taal: per veld een naam en een korte waarde. */
export function leesbareInvoer(invoer: unknown, titels: Record<string, string> = {}): StapVeld[] {
  if (!isObject(invoer)) return [];
  return Object.entries(invoer)
    .map(([naam, waarde]) => ({ naam: titels[naam] ?? veldNaam(naam), waarde: kort(waardeTekst(waarde), MAX_WAARDE) }))
    .filter((v) => v.waarde)
    .slice(0, MAX_VELDEN);
}

/**
 * Wat een uitkomst opleverde, voor een tool zonder eigen `vatSamen`. Kijkt naar
 * de eerste regels ("50 van 1.204 rijen", "Geen rijen voor deze vraag") en
 * anders naar het aantal regels van een tabel.
 */
export function standaardUitkomst(tekst: string): string {
  const regels = tekst
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  if (regels.length === 0) return NIETS_GEVONDEN;
  const kop = regels.slice(0, 3).join("\n");

  const vanRijen = /([\d.]+) van ([\d.]+) rijen/.exec(kop);
  if (vanRijen) return vanRijen[1] === vanRijen[2] ? `${vanRijen[1]} rijen` : `${vanRijen[1]} van ${vanRijen[2]} rijen`;
  if (/^(geen\b|niets\b|er (is|zijn|staan) geen\b)|niet gevonden|geen uitkomst|\bgeen\b.{0,60}\bgevonden/im.test(kop)) return NIETS_GEVONDEN;
  if (/^ongeldige?\b/im.test(kop)) return "Ongeldige invoer";
  const aantal = /^([\d.]+) (rijen|campagnes|advertentiesets|advertenties|mailings|resultaten|pagina's|items)\b/im.exec(kop);
  if (aantal) return `${aantal[1]} ${aantal[2].toLowerCase()}`;

  const tabel = regels.filter((r) => r.includes(" | ") && !/^TOTAAL\b/.test(r)).length;
  if (tabel > 1) return `${nl.format(tabel - 1)} ${tabel - 1 === 1 ? "rij" : "rijen"}`;
  return "Opgehaald";
}

/** "Google Analytics · Rapport" wordt bron "Google Analytics" en wat "Rapport". */
export function bronEnWat(label: string): { bron: string; wat?: string } {
  const plek = label.indexOf(" · ");
  if (plek === -1) return { bron: label };
  const wat = label.slice(plek + 3).trim();
  return { bron: label.slice(0, plek).trim(), ...(wat && { wat: wat[0].toUpperCase() + wat.slice(1) }) };
}

/** Wat het model schreef voordat het tools aanriep, als korte zin zonder opmaak. */
export function waaromVan(tekst: string): string | undefined {
  const schoon = tekst
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*([-*]|\d+\.)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return schoon ? kort(schoon, MAX_WAAROM) : undefined;
}

type Stapbaar = Pick<ChatTool, "label" | "soort" | "veldTitels" | "vatSamen" | "stapTitel">;

export interface Aanroep {
  id: string;
  name: string;
  input: unknown;
}

/** Een stap zodra de aanroep begint: nog `bezig`, zonder uitkomst. */
export function beginStap(tool: Stapbaar | undefined, aanroep: Aanroep, ronde: number, waarom?: string): GesprekStap {
  const label = tool?.label ?? aanroep.name;
  const soort = tool?.soort ?? "pagina";
  const invoer = isObject(aanroep.input) ? aanroep.input : {};
  const { bron, wat } = bronEnWat(label);
  let titel: string | undefined;
  try {
    titel = tool?.stapTitel?.(invoer) || undefined;
  } catch {
    titel = undefined;
  }
  const welke = titel ?? wat;
  return {
    id: aanroep.id,
    label,
    invoer: kort(JSON.stringify(aanroep.input ?? {}), MAX_INVOER),
    ok: true,
    soort,
    bron,
    ...(welke && { wat: kort(welke, MAX_WAARDE) }),
    // Bij een vaardigheid zegt de naam genoeg.
    velden: soort === "vaardigheid" ? [] : leesbareInvoer(invoer, tool?.veldTitels),
    ronde,
    ...(waarom && { waarom }),
    bezig: true,
  };
}

/** De stap als de aanroep klaar is: gelukt met wat het opleverde, of mislukt met de melding. */
export function rondStapAf(
  begin: GesprekStap,
  tool: Stapbaar | undefined,
  invoer: unknown,
  uitkomst: { tekst: string; fout: boolean },
  ms: number
): GesprekStap {
  const { bezig: _bezig, ...stap } = begin;
  const duur = Math.max(0, Math.round(ms));
  if (uitkomst.fout) return { ...stap, ok: false, melding: kort(uitkomst.tekst, MAX_MELDING), ms: duur };
  let samenvatting: string;
  try {
    samenvatting = tool?.vatSamen ? tool.vatSamen(uitkomst.tekst, isObject(invoer) ? invoer : {}) : standaardUitkomst(uitkomst.tekst);
  } catch {
    samenvatting = standaardUitkomst(uitkomst.tekst);
  }
  return { ...stap, ok: true, uitkomst: kort(samenvatting || "Opgehaald", MAX_UITKOMST), ms: duur };
}

function tekstVeld(o: Record<string, unknown>, naam: string, max: number): string | undefined {
  const w = o[naam];
  return typeof w === "string" && w.trim() ? kort(w.trim(), max) : undefined;
}

/** Een stap uit de stroom of uit een bewaard gesprek; `null` als hij niet klopt. */
export function leesStap(waarde: unknown): GesprekStap | null {
  if (!isObject(waarde)) return null;
  const label = tekstVeld(waarde, "label", 200);
  if (!label || typeof waarde.invoer !== "string") return null;
  const soort = SOORTEN.find((s) => s === waarde.soort);
  const velden = Array.isArray(waarde.velden)
    ? waarde.velden
        .filter(isObject)
        .map((v) => ({ naam: tekstVeld(v, "naam", MAX_WAARDE), waarde: tekstVeld(v, "waarde", MAX_WAARDE) }))
        .filter((v): v is StapVeld => !!v.naam && !!v.waarde)
        .slice(0, MAX_VELDEN)
    : undefined;
  const getal = (naam: string) => {
    const w = waarde[naam];
    return typeof w === "number" && Number.isFinite(w) && w >= 0 ? Math.round(w) : undefined;
  };
  const id = tekstVeld(waarde, "id", 100);
  const bron = tekstVeld(waarde, "bron", 200);
  const wat = tekstVeld(waarde, "wat", MAX_WAARDE);
  const melding = tekstVeld(waarde, "melding", MAX_MELDING);
  const uitkomst = tekstVeld(waarde, "uitkomst", MAX_UITKOMST);
  const waarom = tekstVeld(waarde, "waarom", MAX_WAAROM);
  const ronde = getal("ronde");
  const ms = getal("ms");
  return {
    label,
    invoer: kort(waarde.invoer, MAX_INVOER),
    ok: waarde.ok === true,
    ...(melding && { melding }),
    ...(id && { id }),
    ...(soort && { soort }),
    ...(bron && { bron }),
    ...(wat && { wat }),
    ...(velden && { velden }),
    ...(uitkomst && { uitkomst }),
    ...(ronde !== undefined && ronde > 0 && { ronde }),
    ...(ms !== undefined && { ms }),
    ...(waarom && { waarom }),
    ...(waarde.bezig === true && { bezig: true }),
  };
}

/** Voegt een stap toe, of werkt een lopende stap met hetzelfde id bij. */
export function zetStap(stappen: GesprekStap[], stap: GesprekStap): GesprekStap[] {
  const plek = stap.id ? stappen.findIndex((s) => s.id === stap.id) : -1;
  if (plek === -1) return [...stappen, stap];
  // De eerste melding van een ronde draagt het "waarom"; de update hoeft dat niet te herhalen.
  return stappen.map((s, i) => (i === plek ? { ...s, ...stap, ...(stap.bezig ? {} : { bezig: undefined }) } : s));
}

/** De soort van een stap; oudere stappen hebben er geen en waren altijd een bron. */
export function soortVan(stap: GesprekStap): StapSoort {
  return stap.soort ?? "pagina";
}

export interface StappenOverzicht {
  bronnen: number;
  vaardigheden: number;
  zoekacties: number;
  acties: number;
  mislukt: number;
  /** De zoektijd: per ronde de langste stap, want die liepen tegelijk. */
  ms: number;
}

export function overzichtVan(stappen: GesprekStap[], vasteVaardigheden: string[] = []): StappenOverzicht {
  const bronnen = new Set<string>();
  const vaardigheden = new Set(vasteVaardigheden);
  let zoekacties = 0;
  let acties = 0;
  let mislukt = 0;
  const perRonde = new Map<number, number>();
  let losseMs = 0;
  for (const stap of stappen) {
    const soort = soortVan(stap);
    if (soort === "pagina" || soort === "extern") {
      zoekacties += 1;
      bronnen.add(stap.bron ?? bronEnWat(stap.label).bron);
    } else if (soort === "vaardigheid") {
      vaardigheden.add(stap.wat ?? stap.label);
    } else {
      acties += 1;
    }
    if (!stap.ok && !stap.bezig) mislukt += 1;
    if (stap.ms !== undefined) {
      if (stap.ronde) perRonde.set(stap.ronde, Math.max(perRonde.get(stap.ronde) ?? 0, stap.ms));
      else losseMs += stap.ms;
    }
  }
  const ms = [...perRonde.values()].reduce((som, m) => som + m, losseMs);
  return { bronnen: bronnen.size, vaardigheden: vaardigheden.size, zoekacties, acties, mislukt, ms };
}

/** "0,4 s", "12 s" of "1 min 5 s". */
export function duurTekst(ms: number): string {
  if (ms < 1000) return `${(Math.max(ms, 100) / 1000).toLocaleString("nl-NL", { maximumFractionDigits: 1 })} s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`;
}

function telwoord(n: number, enkel: string, meer: string): string {
  return `${n} ${n === 1 ? enkel : meer}`;
}

/** De regel onder het antwoord: "3 bronnen · 1 vaardigheid · 7 zoekacties · 1 mislukt · 12 s". */
export function overzichtTekst(o: StappenOverzicht): string {
  return [
    o.bronnen > 0 && telwoord(o.bronnen, "bron", "bronnen"),
    o.vaardigheden > 0 && telwoord(o.vaardigheden, "vaardigheid", "vaardigheden"),
    o.zoekacties > 0 && telwoord(o.zoekacties, "zoekactie", "zoekacties"),
    o.acties > 0 && telwoord(o.acties, "actie", "acties"),
    o.mislukt > 0 && `${o.mislukt} mislukt`,
    o.ms > 0 && duurTekst(o.ms),
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface StappenRonde {
  /** `null` bij oudere stappen zonder ronde. */
  ronde: number | null;
  waarom?: string;
  stappen: { stap: GesprekStap; index: number }[];
}

/** De stappen per ronde, in volgorde. */
export function perRonde(stappen: GesprekStap[]): StappenRonde[] {
  const rondes: StappenRonde[] = [];
  stappen.forEach((stap, index) => {
    const ronde = stap.ronde ?? null;
    let groep = rondes.find((r) => r.ronde === ronde);
    if (!groep) {
      groep = { ronde, stappen: [] };
      rondes.push(groep);
    }
    if (!groep.waarom && stap.waarom) groep.waarom = stap.waarom;
    groep.stappen.push({ stap, index });
  });
  return rondes;
}

/** Bij een mislukte stap: het nummer (vanaf 1) van een latere poging met dezelfde tool die wel lukte. */
export function laterGelukt(stappen: GesprekStap[], index: number): number | null {
  const stap = stappen[index];
  if (!stap || stap.ok || stap.bezig) return null;
  const later = stappen.findIndex((s, i) => i > index && s.ok && !s.bezig && s.label === stap.label);
  return later === -1 ? null : later + 1;
}

/**
 * De melding bij een mislukte stap zoals een collega hem leest. Sommige
 * meldingen zijn aan het model gericht ("Probeer het niet opnieuw"); die
 * zeggen hier wat er aan de hand was.
 */
export function meldingVoorMens(melding: string): string {
  if (melding.startsWith("De data kon niet worden geladen")) return "De bron was niet bereikbaar.";
  if (melding.startsWith("Deze tool bestaat niet")) return "Deze bron is voor jou niet beschikbaar.";
  return melding;
}
