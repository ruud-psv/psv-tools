import { TEMPLATES, kiesTemplate, type TaakInvoer } from "@/lib/asana/brief";
import type { Template } from "@/lib/mail-builder/html";

/**
 * De Mail Briefer: een collega van een exploitatie vult in vier stappen een
 * briefing in, en PSV Tools maakt daar de content brief van die de automaat
 * al leest (`lib/asana/brief.ts`, zie `docs/maileon-concept.md`). Zo hoeft
 * niemand het sjabloon van de brief met de hand te volgen, en bouwt de
 * automaat het concept in Maileon zoals bij elke andere aanvraag.
 *
 * Dit bestand is puur (geen netwerk): de pagina en de server gebruiken het
 * allebei. Zie `docs/mail-briefer.md`.
 */

export interface Knop {
  tekst: string;
  link: string;
}

export interface Header {
  /** Het CDN-adres op Bunny, waar de server het beeld neerzette. */
  url: string;
  bron: "fileflow" | "upload";
  /** De naam van de foto in FileFlow of van het bestand, om te tonen. */
  naam?: string;
}

export interface Briefing {
  /** Waar de mail over gaat, in een paar woorden: wordt de naam van de taak. */
  titel: string;
  /** Uit het veld "PSV | Exploitatie" van het productiebord. */
  exploitaties: string[];
  /** Volgt uit de exploitatie en de titel; aan te passen. Leeg = nog niet gekozen. */
  template: Template | "";
  /** JJJJ-MM-DD */
  verzenddatum: string;
  /** UU:MM */
  verzendtijd: string;
  doelgroepen: string[];
  /** De opt-in (preference in Maileon) zoals de collega hem koos. */
  optIn: string;
  /** De tekst voor de footer bij die opt-in: "… interesse hebt in <dit>". */
  optInFooter: string;
  header: Header | null;
  onderwerp: string;
  previewTekst: string;
  /** De tekst van de mail, met aanhef en kopjes, zonder knoppen en afsluiting. */
  tekst: string;
  knoppen: Knop[];
  /** "Met vriendelijke groet, …" of een slotzin. */
  afsluiting: string;
  /** Alleen nodig zonder knoppen: waar de header naartoe linkt. */
  headerLink: string;
}

export const LEGE_BRIEFING: Briefing = {
  titel: "",
  exploitaties: [],
  template: "",
  verzenddatum: "",
  verzendtijd: "10:00",
  doelgroepen: [],
  optIn: "",
  optInFooter: "",
  header: null,
  onderwerp: "",
  previewTekst: "",
  tekst: "",
  knoppen: [],
  afsluiting: "",
  headerLink: "",
};

export const MAX_KNOPPEN = 2;
/** De brief leest een knop als "Button: TEKST: link", met hooguit 50 tekens en geen dubbele punt in de tekst. */
export const MAX_KNOPTEKST = 50;
export const MAX_TITEL = 80;

export type Stap = "campagne" | "vormgeving";

/* ---------- Kleine regels ---------- */

const DAG = /^\d{4}-\d{2}-\d{2}$/;
const TIJD = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isDag(waarde: string): boolean {
  if (!DAG.test(waarde)) return false;
  const d = new Date(`${waarde}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === waarde;
}

export function isTijd(waarde: string): boolean {
  return TIJD.test(waarde);
}

/** Een link zoals de collega hem typt: "psv.nl/tickets" wordt "https://psv.nl/tickets". Leeg als het geen link is. */
export function schoneLink(waarde: string): string {
  const link = waarde.trim();
  if (!link || /\s/.test(link)) return "";
  if (/^https?:\/\//i.test(link)) return /^https?:\/\/[^/\s.]+\.[^/\s]+/i.test(link) ? link : "";
  if (/^www\./i.test(link) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(link)) return `https://${link}`;
  return "";
}

/** De tekst op een knop: geen dubbele punten (die scheiden in de brief tekst en link), geen witruimte eromheen. */
export function schoneKnoptekst(tekst: string): string {
  return tekst.replace(/:/g, "").replace(/\s+/g, " ").trim();
}

export function footerVoor(optIn: string): string {
  const naam = optIn.trim();
  return naam ? `Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in ${naam}` : "";
}

const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const DAGEN = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];

/** "zondag 14 februari 2027", zoals in het Rood-Witte Boekje. */
export function datumTekst(dag: string): string {
  if (!isDag(dag)) return dag;
  const d = new Date(`${dag}T12:00:00Z`);
  return `${DAGEN[d.getUTCDay()]} ${d.getUTCDate()} ${MAANDEN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "10.00 uur" */
export function tijdTekst(tijd: string): string {
  return isTijd(tijd) ? `${tijd.replace(":", ".")} uur` : tijd;
}

/**
 * Een kloktijd in Nederland als UTC (ISO), voor de deadline van de taak in
 * Asana (`due_at`). Werkt in winter- en zomertijd.
 */
export function amsterdamNaarUtc(dag: string, tijd: string): string | null {
  if (!isDag(dag) || !isTijd(tijd)) return null;
  for (const uren of [1, 2]) {
    const kandidaat = new Date(`${dag}T${tijd}:00Z`);
    kandidaat.setUTCHours(kandidaat.getUTCHours() - uren);
    const terug = kandidaat.toLocaleString("sv-SE", { timeZone: "Europe/Amsterdam" }).slice(0, 16);
    if (terug === `${dag} ${tijd}`) return kandidaat.toISOString();
  }
  // Het uur dat bij de overgang naar zomertijd niet bestaat: dan een uur later.
  const kandidaat = new Date(`${dag}T${tijd}:00Z`);
  kandidaat.setUTCHours(kandidaat.getUTCHours() - 1);
  return kandidaat.toISOString();
}

/* ---------- Afsluiting ---------- */

const AFSLUITING = /^\s*(met\s+)?((vriendelijke|sportieve|hartelijke|rood-witte)\s+)?groet(en)?\b/i;
const SLOTZIN = /^\s*(hopelijk\s+)?tot\s+(ziens|snel|dan|straks|morgen|zaterdag|zondag|vrijdag|later)\b/i;

/**
 * Haalt de afsluiting van een tekst af (uit de generator, of geplakt): vanaf
 * "Met vriendelijke groet," tot het eind, of een slotzin als laatste alinea
 * ("Tot ziens in het Philips Stadion!"). De knoppen komen ertussen.
 */
export function splitsAfsluiting(tekst: string): { tekst: string; afsluiting: string } {
  const alineas = tekst.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/);
  const groet = alineas.findIndex((a) => AFSLUITING.test(a));
  if (groet > 0) {
    return { tekst: alineas.slice(0, groet).join("\n\n").trim(), afsluiting: alineas.slice(groet).join("\n\n").trim() };
  }
  const laatste = alineas[alineas.length - 1] ?? "";
  if (alineas.length > 1 && SLOTZIN.test(laatste) && !laatste.includes("\n") && laatste.trim().length <= 80) {
    return { tekst: alineas.slice(0, -1).join("\n\n").trim(), afsluiting: laatste.trim() };
  }
  return { tekst: tekst.trim(), afsluiting: "" };
}

/* ---------- Template ---------- */

/** Het template dat bij de exploitatie en de titel hoort, met de regels van de automaat (`kiesTemplate`). */
export function templateVoor(b: Pick<Briefing, "titel" | "exploitaties">): Template | null {
  return kiesTemplate({ naam: b.titel, notes: `Exploitatie: ${b.exploitaties.join(", ")}` })?.template ?? null;
}

/* ---------- Controle ---------- */

/** Wat er per stap nog mist, in gewone taal. Leeg = de stap is klaar. */
export function ontbreekt(b: Briefing, stap: Stap, vandaag?: string): string[] {
  const uit: string[] = [];
  if (stap === "campagne") {
    if (!b.titel.trim()) uit.push("Waar gaat de mail over?");
    else if (b.titel.trim().length > MAX_TITEL) uit.push(`De titel is te lang (hooguit ${MAX_TITEL} tekens).`);
    if (!b.exploitaties.length) uit.push("Kies een exploitatie.");
    if (!isDag(b.verzenddatum)) uit.push("Kies een verzenddatum.");
    else if (vandaag && b.verzenddatum < vandaag) uit.push("De verzenddatum ligt in het verleden.");
    if (!isTijd(b.verzendtijd)) uit.push("Kies een verzendtijd.");
    if (!b.doelgroepen.length) uit.push("Kies een doelgroep.");
    if (!b.optIn.trim()) uit.push("Kies een opt-in.");
    return uit;
  }
  if (!b.template) uit.push("Kies een template.");
  if (!b.onderwerp.trim()) uit.push("Vul het onderwerp in.");
  if (!b.tekst.trim()) uit.push("Schrijf de tekst van de mail.");
  if (b.knoppen.length > MAX_KNOPPEN) uit.push(`Hooguit ${MAX_KNOPPEN} knoppen.`);
  b.knoppen.forEach((k, i) => {
    const n = b.knoppen.length > 1 ? ` ${i + 1}` : "";
    if (!schoneKnoptekst(k.tekst)) uit.push(`Knop${n} heeft geen tekst.`);
    else if (schoneKnoptekst(k.tekst).length > MAX_KNOPTEKST) uit.push(`De tekst op knop${n} is te lang (hooguit ${MAX_KNOPTEKST} tekens).`);
    if (!schoneLink(k.link)) uit.push(`Knop${n} heeft geen geldige link.`);
  });
  if (!b.knoppen.length && !schoneLink(b.headerLink)) uit.push("Zonder knop: vul in waar de header naartoe linkt.");
  return uit;
}

/* ---------- De content brief ---------- */

const STREEP = "----------------------------------------";

/** De links voor "Link / URL CTA": die van de knoppen op volgorde, of zonder knop de link van de header. */
export function ctaLinks(b: Pick<Briefing, "knoppen" | "headerLink">): string[] {
  const links = b.knoppen.map((k) => schoneLink(k.link)).filter(Boolean);
  if (links.length) return [...new Set(links)];
  const header = schoneLink(b.headerLink);
  return header ? [header] : [];
}

/** De copy zoals in de brief: tekst, dan de knoppen ("Button: TEKST: link"), dan de afsluiting. */
export function briefCopy(b: Pick<Briefing, "tekst" | "knoppen" | "afsluiting">): string {
  const knoppen = b.knoppen
    .map((k) => ({ tekst: schoneKnoptekst(k.tekst), link: schoneLink(k.link) }))
    .filter((k) => k.tekst && k.link)
    .map((k) => `Button: ${k.tekst}: ${k.link}`);
  return [b.tekst.trim(), ...knoppen, b.afsluiting.trim()].filter(Boolean).join("\n\n");
}

/**
 * De naam van de taak in Asana: "TICKETING | Kaartverkoop PSV - Ajax | E-mail".
 * De exploitatie in hoofdletters vooraan, zoals in het productiebord; de
 * automaat haalt die en "E-mail" er weer af voor de naam van de mailing.
 */
export function taakNaam(b: Pick<Briefing, "titel" | "exploitaties">, test: boolean): string {
  const exploitatie = b.exploitaties.map((e) => e.trim().toUpperCase()).filter(Boolean).join(", ");
  const titel = b.titel.replace(/\|/g, "-").replace(/\s+/g, " ").trim();
  return [test ? "TEST" : "", exploitatie, titel, "E-mail"].filter(Boolean).join(" | ");
}

/**
 * De beschrijving van de taak: een regel met exploitatie en template (die
 * leest de automaat, ook zonder custom fields), dan de content brief in het
 * sjabloon dat `leesBrief` kent. Geen DMID: die maakt Asana later.
 */
export function briefNotes(b: Briefing, opties: { door?: string } = {}): string {
  const meta = [
    `Exploitatie: ${b.exploitaties.join(", ")}`,
    b.template ? `Template: ${TEMPLATES[b.template].label}` : "",
    opties.door ? `Aangevraagd via de Mail Briefer in PSV Tools door ${opties.door.replace(/[|\n]/g, " ").trim()}` : "Aangevraagd via de Mail Briefer in PSV Tools",
  ].filter(Boolean);
  const verzending = [datumTekst(b.verzenddatum), tijdTekst(b.verzendtijd)].filter(Boolean).join(", ");
  return [
    `MAIL BRIEFER: ${meta.join(" | ")}`,
    "",
    "💻 CONTENT BRIEF",
    "",
    STREEP,
    "",
    "Datum verzending en tijd",
    verzending,
    "Doelgroepen",
    ...b.doelgroepen,
    "Opt-in(s)",
    b.optIn.trim(),
    "Link / URL CTA",
    ...ctaLinks(b),
    "Dynamic content?",
    "Nee",
    "",
    "Copy (Briefing)",
    "",
    STREEP,
    "",
    "Onderwerp",
    b.onderwerp.trim(),
    "",
    "Snippet",
    "",
    STREEP,
    "",
    b.previewTekst.trim(),
    "",
    "Copy",
    "",
    briefCopy(b),
    "",
    "Footer",
    "",
    STREEP,
    "",
    footerVoor(b.optInFooter || b.optIn),
    "",
    STREEP,
    "",
  ].join("\n");
}

/** De taak zoals de automaat hem leest: voor het voorbeeld in de briefer en de test. */
export function alsTaak(b: Briefing, opties: { test: boolean; door?: string }): TaakInvoer {
  return { naam: taakNaam(b, opties.test), notes: briefNotes(b, opties), dueOn: b.verzenddatum || undefined };
}

/* ---------- Invoer van de pagina ---------- */

function tekstVeld(waarde: unknown, max: number): string {
  return typeof waarde === "string" ? waarde.slice(0, max) : "";
}

function lijst(waarde: unknown, max: number, lengte: number): string[] {
  return Array.isArray(waarde)
    ? waarde.filter((v): v is string => typeof v === "string").map((v) => v.trim().slice(0, lengte)).filter(Boolean).slice(0, max)
    : [];
}

/**
 * Een briefing uit een verzoek van de pagina: alleen de bekende velden, met
 * een maximale lengte. Vult de controle (`ontbreekt`) niet in: dat doet de
 * route.
 */
export function leesBriefing(invoer: unknown): Briefing {
  const b = (invoer && typeof invoer === "object" ? invoer : {}) as Record<string, unknown>;
  const template = typeof b.template === "string" && b.template in TEMPLATES ? (b.template as Template) : "";
  const h = b.header && typeof b.header === "object" ? (b.header as Record<string, unknown>) : null;
  const header: Header | null =
    h && typeof h.url === "string" && /^https:\/\//.test(h.url)
      ? { url: h.url.slice(0, 500), bron: h.bron === "fileflow" ? "fileflow" : "upload", ...(typeof h.naam === "string" && { naam: h.naam.slice(0, 200) }) }
      : null;
  const knoppen = Array.isArray(b.knoppen)
    ? b.knoppen
        .filter((k): k is Record<string, unknown> => Boolean(k) && typeof k === "object")
        .slice(0, MAX_KNOPPEN)
        .map((k) => ({ tekst: tekstVeld(k.tekst, 200), link: tekstVeld(k.link, 1000) }))
    : [];
  return {
    titel: tekstVeld(b.titel, 200),
    exploitaties: lijst(b.exploitaties, 10, 60),
    template,
    verzenddatum: tekstVeld(b.verzenddatum, 10),
    verzendtijd: tekstVeld(b.verzendtijd, 5),
    doelgroepen: lijst(b.doelgroepen, 10, 100),
    optIn: tekstVeld(b.optIn, 200),
    optInFooter: tekstVeld(b.optInFooter, 200),
    header,
    onderwerp: tekstVeld(b.onderwerp, 300).replace(/\s*\n\s*/g, " "),
    previewTekst: tekstVeld(b.previewTekst, 300).replace(/\s*\n\s*/g, " "),
    tekst: tekstVeld(b.tekst, 20_000),
    knoppen,
    afsluiting: tekstVeld(b.afsluiting, 1000),
    headerLink: tekstVeld(b.headerLink, 1000),
  };
}
