import { NAAM_ADVIES } from "@/lib/maileon/concept-naam";
import type { Template } from "@/lib/mail-builder/html";

import { HEADER_LINK_PUNT } from "./beelden";

/**
 * Een content brief uit Asana omzetten naar een opzet voor de Mail Builder,
 * voor elk template dat de Mail Builder kent. Zonder AI: vaste regels op het
 * sjabloon van de content brief ("💻 CONTENT BRIEF" met Doelgroepen,
 * Onderwerp, Snippet, Copy, Footer, Header). De tekst blijft letterlijk wat de
 * aanvrager schreef; alleen de opbouw (blokken, titels, knoppen,
 * opsommingen) wordt afgeleid. Wat niet zeker is, komt in de punten, zodat
 * Digital het ziet.
 *
 * Puur (geen netwerk, geen React), zodat de route en de tests hem delen. De
 * HTML maakt `lib/asana/mail.ts` daarna met de generator van de Mail Builder.
 */

/* ---------- Templates ---------- */

export interface TemplateInfo {
  /** Zoals in de Mail Builder en in de naam van de mailing. */
  label: string;
  /** Staat het in de keuzelijst van de Mail Builder? De rest staat daar "tijdelijk uit". */
  inKeuzelijst: boolean;
}

export const TEMPLATES: Record<Template, TemplateInfo> = {
  kaartverkoop: { label: "PSV Kaartverkoop", inKeuzelijst: true },
  prematch: { label: "PSV 1 Pre-match", inKeuzelijst: true },
  prematchvrouwen: { label: "PSV Vrouwen Pre-match", inKeuzelijst: true },
  fanstore: { label: "PSV FANstore", inKeuzelijst: false },
  business: { label: "PSV Business", inKeuzelijst: false },
  partnerships: { label: "PSV Partnerships", inKeuzelijst: false },
  soccerschool: { label: "PSV Soccer School", inKeuzelijst: false },
  tours: { label: "PSV Tours", inKeuzelijst: false },
  psvplay: { label: "PSV Play", inKeuzelijst: false },
  enquete: { label: "PSV Enquête", inKeuzelijst: false },
  phoxy: { label: "Phoxy Club", inKeuzelijst: false },
  fcpsvo12: { label: "FC PSV O12", inKeuzelijst: false },
  fcpsvo16: { label: "FC PSV O16", inKeuzelijst: false },
};

/* ---------- Typen ---------- */

export interface BriefVelden {
  /** Stond er een content brief in de beschrijving? */
  gevonden: boolean;
  doelgroep: string;
  optIn: string;
  ctaLink: string;
  dynamisch: { keuze: "ja" | "nee" | "onbekend"; velden: string[] };
  onderwerp: string;
  snippet: string;
  copy: string;
  footer: string;
  header: string;
}

/** Een blok zoals de Mail Builder het kent (een deel van `BodyBlock`). */
export interface BlokOpzet {
  titel?: string;
  content: string;
  blockBg: "wit" | "grijs";
  heeftCta: boolean;
  ctaLabel: string;
  ctaUrl: string;
}

/** Een pre-match-blok (een deel van `PrematchBlock`). De afbeelding komt niet uit de brief. */
export interface PrematchBlokOpzet {
  type: "content";
  bg: "wit" | "lichtgrijs";
  titel: string;
  tekst: string;
  heeftCta: boolean;
  ctaLabel: string;
  ctaUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageLink: string;
}

/**
 * Wat in de staat van de Mail Builder komt (een deel van `MailBuilderState`);
 * de rest blijft de standaard van het template. Velden die er niet in staan,
 * laten die standaard staan.
 */
export interface MailOpzet {
  template: Template;
  dmid?: string;
  mailNaam: string;
  preheaderTekst: string;
  utmCampaign: string;
  heroLink?: string;
  /** Alt-tekst van de header: het onderwerp zonder emoji vooraan. */
  heroAlt?: string;
  /** De header uit een bijlage "header.jpg" (op Bunny); anders die van het template. */
  heroPreviewUrl?: string;
  /** Alleen als de brief een aanhef heeft; anders die van het template. */
  aanhefText?: string;
  blocks: BlokOpzet[];
  heeftAfsluitRegel: boolean;
  afsluitRegel: string;
  disclaimerTekst?: string;
  // Pre-match (PSV 1 en Vrouwen)
  prematchBlocks?: PrematchBlokOpzet[];
  prematchHeeftCta?: boolean;
  prematchCtaUrl?: string;
  // PSV Play
  psvplayIntroText?: string;
  psvplayCta1Label?: string;
  psvplayCta1Url?: string;
  psvplayCta2Label?: string;
  psvplayCta2Url?: string;
  /** Beelden uit bijlagen "video-1.jpg", "video-2.jpg", … voor de video-items (index 0 = video 1). */
  psvplayVideoBeelden?: string[];
  // Enquête en Phoxy
  enqueteCtaLabel?: string;
  enqueteCtaUrl?: string;
  phoxyCtaUrl?: string;
}

export interface Punt {
  soort: "nodig" | "let-op";
  tekst: string;
}

export interface BriefUitkomst {
  velden: BriefVelden;
  /** `null` als niet te bepalen is welk template het wordt. */
  opzet: MailOpzet | null;
  onderwerp: string;
  punten: Punt[];
}

export interface TaakInvoer {
  naam: string;
  notes: string;
  dueOn?: string;
  /** Custom fields als naam → waarde; in het testproject leeg. */
  velden?: Record<string, string>;
}

/* ---------- De brief lezen ---------- */

type Sleutel = "doelgroep" | "optIn" | "cta" | "dynamisch" | "onderwerp" | "snippet" | "copy" | "footer" | "header" | "negeer";

function labelVan(regel: string): Sleutel | "einde" | null {
  const r = regel.trim().toLowerCase();
  if (!r) return null;
  if (r.includes("creative brief")) return "einde";
  if (r.startsWith("datum verzending")) return "negeer";
  if (r === "doelgroepen" || r === "doelgroep") return "doelgroep";
  if (r.startsWith("opt-in")) return "optIn";
  if (r.startsWith("link / url cta")) return "cta";
  if (r.startsWith("dynamic content")) return "dynamisch";
  if (r === "dmid" || /^dmid\s*:/.test(r)) return "negeer";
  if (r.startsWith("copy (briefing)")) return "negeer";
  if (r === "onderwerp") return "onderwerp";
  if (r === "snippet") return "snippet";
  if (r === "copy") return "copy";
  if (r === "footer") return "footer";
  if (r === "header") return "header";
  return null;
}

const SCHEIDING = /^\s*-{5,}\s*$/;

function schoneRegels(regels: string[]): string {
  return regels
    .map((r) => r.trim())
    .filter(Boolean)
    .join("\n");
}

function leesDynamisch(waarde: string): BriefVelden["dynamisch"] {
  const t = waarde.replace(/\s+/g, " ").trim();
  let keuze: BriefVelden["dynamisch"]["keuze"] = "onbekend";
  let rest = "";
  const beide = t.match(/^ja\s*\/\s*nee\b\s*(.*)$/i);
  if (beide) {
    rest = beide[1];
  } else if (/^ja\b/i.test(t)) {
    keuze = "ja";
    rest = t.replace(/^ja\b[\s:,-]*/i, "");
  } else if (/^nee\b/i.test(t)) {
    keuze = "nee";
  } else {
    rest = t;
  }
  const velden = rest
    .replace(/[()]/g, "")
    .split(/[,;]/)
    .map((v) => v.trim())
    .filter(Boolean);
  return { keuze, velden };
}

/** Haalt de velden uit de content brief in de beschrijving van de taak. */
export function leesBrief(notes: string): BriefVelden {
  const regels = notes.replace(/\r\n?/g, "\n").replace(/ /g, " ").split("\n");
  const start = regels.findIndex((r) => /content brief/i.test(r));
  const delen: Partial<Record<Sleutel, string[]>> = {};
  let huidig: Sleutel | null = null;
  let templateNaamVolgt = false;

  for (const regel of regels.slice(start + 1)) {
    const label = labelVan(regel);
    if (label === "einde") break;
    // Het template hoort bij geen ander veld: de regel weg, en onder een los kopje "Template" ook de naam eronder.
    const template = templateRegel(regel);
    if (template) {
      templateNaamVolgt = template === "kopje";
      continue;
    }
    if (templateNaamVolgt && regel.trim() && !SCHEIDING.test(regel)) {
      templateNaamVolgt = false;
      if (!label) continue;
    }
    if (label) {
      huidig = label;
      delen[label] = delen[label] ?? [];
      continue;
    }
    if (!huidig || huidig === "negeer") continue;
    if (SCHEIDING.test(regel) || /^\s*controleer vóór/i.test(regel)) continue;
    delen[huidig]!.push(regel);
  }

  const copyRegels = delen.copy ?? [];
  while (copyRegels.length && !copyRegels[0].trim()) copyRegels.shift();
  while (copyRegels.length && !copyRegels[copyRegels.length - 1].trim()) copyRegels.pop();

  return {
    gevonden: start >= 0,
    doelgroep: schoneRegels(delen.doelgroep ?? []),
    optIn: schoneRegels(delen.optIn ?? []),
    ctaLink: eersteLink(schoneRegels(delen.cta ?? [])) ?? "",
    dynamisch: leesDynamisch(schoneRegels(delen.dynamisch ?? [])),
    onderwerp: schoneRegels(delen.onderwerp ?? []).replace(/\n/g, " "),
    snippet: schoneRegels(delen.snippet ?? []).replace(/\n/g, " "),
    copy: copyRegels.map((r) => r.replace(/\s+$/, "")).join("\n"),
    footer: schoneRegels(delen.footer ?? []).replace(/\n/g, " "),
    header: schoneRegels(delen.header ?? []),
  };
}

function eersteLink(tekst: string): string | undefined {
  const m = tekst.match(/(?:https?:\/\/|www\.)[^\s<>"]+/i);
  return m ? m[0].replace(/[.,;)]+$/, "") : undefined;
}

/* ---------- Copy naar blokken ---------- */

function escapeHtml(tekst: string): string {
  return tekst.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "Button: LABEL: url" of "LABEL: url" (zoals "Bestel tickets!: www.psv.nl/…"). */
const KNOP = /^\s*(?:button\s*:\s*)?([^:]{1,50}?)\s*:\s*((?:https?:\/\/|www\.)\S+)\s*$/i;
const DYNAMISCH = /^\s*dynamisch\s*:?\s*(.*)$/i;
const AANHEF = /^\s*(hi|hoi|hallo|beste|dag|lieve)\b[^.!?]{0,40}[,!]?\s*$/i;
const AFSLUITING = /^\s*(met\s+)?((vriendelijke|sportieve|hartelijke|rood-witte)\s+)?groet(en)?\b/i;
const OPSOMMING = /^\s*[-•*·]\s+/;

/**
 * Dynamische velden uit de brief en hun Maileon-token, in de vorm die de Mail
 * Builder al gebruikt. `MEMBERNUMBERPRIOR` (relatienummer) en `FULLNAME`
 * staan al in de footer van het template; de rest eerst controleren.
 */
const VELDEN: Record<string, { token: string; controleren?: boolean }> = {
  relatienummer: { token: "[[% contact 'MEMBERNUMBERPRIOR' '']]" },
  voornaam: { token: "[[% contact 'FIRSTNAME' '']]" },
  achternaam: { token: "[[% contact 'LASTNAME' '']]" },
  naam: { token: "[[% contact 'FULLNAME' '']]" },
  "volledige naam": { token: "[[% contact 'FULLNAME' '']]" },
  "e-mailadres": { token: "[[% email]]" },
  "e-mail": { token: "[[% email]]" },
  geboortedatum: { token: "[[% contact 'BIRTHDAY' '']]", controleren: true },
};

function veldLabel(veld: string): string {
  const t = veld.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function alineas(copy: string): string[][] {
  const uit: string[][] = [];
  let huidig: string[] = [];
  for (const regel of copy.split("\n")) {
    if (!regel.trim()) {
      if (huidig.length) uit.push(huidig);
      huidig = [];
    } else {
      huidig.push(regel);
    }
  }
  if (huidig.length) uit.push(huidig);
  return uit;
}

function isOpsomming(regel: string): boolean {
  return /^(\s{2,}|\t)/.test(regel) || OPSOMMING.test(regel);
}

function isTitel(alinea: string[]): boolean {
  if (alinea.length < 2) return false;
  const eerste = alinea[0];
  const t = eerste.trim();
  return t.length <= 60 && !/[.!?:;,]$/.test(t) && !KNOP.test(eerste) && !DYNAMISCH.test(eerste) && !isOpsomming(eerste);
}

function regelsHtml(regels: string[]): string {
  return regels
    .map((r) => (isOpsomming(r) ? `• ${escapeHtml(r.replace(OPSOMMING, "").trim())}` : escapeHtml(r.trim())))
    .join("<br>");
}

export interface CopyUitkomst {
  aanhef?: string;
  blocks: BlokOpzet[];
  afsluiting?: string;
  onbekendeVelden: string[];
  teControlerenVelden: string[];
}

/** Zet de copy om in aanhef, blokken en afsluiting voor het kaartverkoop-template. */
export function copyNaarBlokken(copy: string): CopyUitkomst {
  const delen = alineas(copy);
  const uit: CopyUitkomst = { blocks: [], onbekendeVelden: [], teControlerenVelden: [] };

  if (delen.length && delen[0].length === 1 && AANHEF.test(delen[0][0])) {
    uit.aanhef = delen
      .shift()![0]
      .trim()
      .replace(/[,!]\s*$/, "")
      .replace(/[([{<]\s*voornaam\s*[)\]}>]/i, "{VOORNAAM}");
  }

  let blok: BlokOpzet | null = null;
  const nieuw = (titel?: string): BlokOpzet => ({
    ...(titel && { titel }),
    content: "",
    blockBg: "wit",
    heeftCta: false,
    ctaLabel: "",
    ctaUrl: "",
  });
  const sluit = () => {
    if (blok && (blok.content || blok.heeftCta)) uit.blocks.push(blok);
    blok = null;
  };
  const voegToe = (html: string) => {
    if (!blok || blok.heeftCta) {
      sluit();
      blok = nieuw();
    }
    blok.content = blok.content ? `${blok.content}<br><br>${html}` : html;
  };
  const zetKnop = (label: string, url: string) => {
    if (!blok || blok.heeftCta) {
      sluit();
      blok = nieuw();
    }
    blok.heeftCta = true;
    blok.ctaLabel = label.trim().toUpperCase();
    blok.ctaUrl = url.replace(/[.,;)]+$/, "");
  };
  const dynamischHtml = (lijst: string) =>
    lijst
      .replace(/[()]/g, "")
      .split(/[,;]/)
      .map((v) => v.trim())
      .filter(Boolean)
      .map((veld) => {
        const bekend = VELDEN[veld.toLowerCase()];
        if (!bekend) uit.onbekendeVelden.push(veld);
        else if (bekend.controleren) uit.teControlerenVelden.push(veld);
        return `<b>${escapeHtml(veldLabel(veld))}:</b> ${bekend ? bekend.token : "[onbekend veld]"}`;
      })
      .join("<br>");

  let afsluiting: string[] | null = null;
  for (const alinea of delen) {
    if (afsluiting) {
      afsluiting.push(regelsHtml(alinea));
      continue;
    }
    if (AFSLUITING.test(alinea[0])) {
      sluit();
      afsluiting = [regelsHtml(alinea)];
      continue;
    }
    let regels = alinea;
    if (isTitel(alinea)) {
      sluit();
      blok = nieuw(alinea[0].trim());
      regels = alinea.slice(1);
    }
    let tekst: string[] = [];
    const spoel = () => {
      if (tekst.length) voegToe(regelsHtml(tekst));
      tekst = [];
    };
    for (const regel of regels) {
      const knop = regel.match(KNOP);
      const dyn = regel.match(DYNAMISCH);
      if (knop) {
        spoel();
        zetKnop(knop[1], knop[2]);
      } else if (dyn) {
        spoel();
        voegToe(dynamischHtml(dyn[1]));
      } else {
        tekst.push(regel);
      }
    }
    spoel();
  }
  sluit();

  // Blokken met een titel om en om grijs en wit, te beginnen met grijs; de rest wit.
  let grijs = true;
  for (const b of uit.blocks) {
    if (b.titel) {
      b.blockBg = grijs ? "grijs" : "wit";
      grijs = !grijs;
    }
  }
  if (afsluiting) uit.afsluiting = afsluiting.join("<br><br>");
  return uit;
}

/* ---------- Naam, DMID en template ---------- */

export function dmidVan(taak: TaakInvoer): string | undefined {
  for (const [naam, waarde] of Object.entries(taak.velden ?? {})) {
    if (/^dmid\d*$/i.test(naam.trim()) && waarde.trim()) return waarde.trim();
  }
  return taak.notes.match(/\bDMID\d{2}-[A-Z0-9]+\b/i)?.[0];
}

export function exploitatieVan(taak: TaakInvoer): string {
  const veld = Object.entries(taak.velden ?? {}).find(([naam]) => /exploitatie/i.test(naam))?.[1];
  return (veld ?? taak.notes.match(/Exploitatie:\s*([^|\n]+)/i)?.[1] ?? "").trim();
}

function sleutelVan(tekst: string): string {
  return tekst
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Namen die in een regel "Template: …" mogen staan. */
const TEMPLATE_NAMEN: Record<string, Template> = {
  kaartverkoop: "kaartverkoop",
  psvkaartverkoop: "kaartverkoop",
  ticketing: "kaartverkoop",
  prematch: "prematch",
  prematchpsv1: "prematch",
  psv1prematch: "prematch",
  prematchvrouwen: "prematchvrouwen",
  psvvrouwenprematch: "prematchvrouwen",
  fanstore: "fanstore",
  psvfanstore: "fanstore",
  merch: "fanstore",
  business: "business",
  psvbusiness: "business",
  partnerships: "partnerships",
  psvpartnerships: "partnerships",
  partner: "partnerships",
  soccerschool: "soccerschool",
  psvsoccerschool: "soccerschool",
  tours: "tours",
  psvtours: "tours",
  kidstour: "tours",
  psvplay: "psvplay",
  play: "psvplay",
  enquete: "enquete",
  psvenquete: "enquete",
  phoxy: "phoxy",
  phoxyclub: "phoxy",
  fcpsvo12: "fcpsvo12",
  o12: "fcpsvo12",
  fcpsvo16: "fcpsvo16",
  o16: "fcpsvo16",
};

function templateVanNaam(naam: string): Template | undefined {
  return TEMPLATE_NAMEN[sleutelVan(naam)];
}

/** "Template" of "Template:" als los kopje, met de naam op een volgende regel. */
const TEMPLATE_KOPJE = /^\s*template\s*:?\s*$/i;

/**
 * Een regel over het template in de brief: "kopje" als de naam op een
 * volgende regel staat, "regel" voor "Template: …" of "Template PSV
 * Kaartverkoop". Zonder dubbele punt alleen met een bekende naam, zodat copy
 * die met het woord "template" begint gewoon copy blijft.
 */
function templateRegel(regel: string): "kopje" | "regel" | null {
  if (TEMPLATE_KOPJE.test(regel)) return "kopje";
  if (/^\s*template\s*:/i.test(regel)) return "regel";
  const naam = regel.match(/^\s*template\s+([^|:]+)$/i)?.[1];
  return naam && templateVanNaam(naam) ? "regel" : null;
}

/**
 * Het template dat in de beschrijving staat: "Template: …" (ook midden in een
 * regel, zoals in de TEST-METADATA-regel), "Template PSV Kaartverkoop" aan het
 * begin van een regel, of een kopje "Template" met de naam op de regel eronder.
 */
function templateUitNotes(notes: string): { template: Template; naam: string } | undefined {
  const regels = notes.replace(/\r\n?/g, "\n").split("\n");
  for (const [i, regel] of regels.entries()) {
    const namen = [...regel.matchAll(/template\s*:\s*([^|]+)/gi)].map((m) => m[1]);
    const zonderDubbelePunt = regel.match(/^\s*template\s+([^|:]+)/i)?.[1];
    if (zonderDubbelePunt) namen.push(zonderDubbelePunt);
    if (TEMPLATE_KOPJE.test(regel)) {
      const volgende = regels.slice(i + 1).find((r) => r.trim() && !SCHEIDING.test(r));
      if (volgende) namen.push(volgende);
    }
    for (const naam of namen) {
      const template = templateVanNaam(naam);
      if (template) return { template, naam: naam.trim() };
    }
  }
  return undefined;
}

/**
 * Welk template het wordt, en waarom:
 * 1. een custom field met "template" in de naam, of het template in de
 *    beschrijving ("Template: …", "Template PSV Kaartverkoop", of een kopje
 *    "Template" met de naam eronder);
 * 2. woorden in de taaknaam (Pre-match, Enquête, Phoxy, O12/O16, PSV Play,
 *    Soccer School, Tours/Kidstour);
 * 3. de exploitatie (Ticketing, Merch, Business, Partner, Soccer School,
 *    Tours, Play).
 */
export function kiesTemplate(taak: TaakInvoer): { template: Template; reden: string } | null {
  const veld = Object.entries(taak.velden ?? {}).find(([naam]) => /template/i.test(naam))?.[1];
  const uitVeld = veld ? templateVanNaam(veld) : undefined;
  if (veld && uitVeld) return { template: uitVeld, reden: `"Template: ${veld.trim()}"` };
  const uitNotes = templateUitNotes(taak.notes);
  if (uitNotes) return { template: uitNotes.template, reden: `"Template: ${uitNotes.naam}"` };

  const naam = taak.naam.toLowerCase();
  const exploitatie = exploitatieVan(taak).toUpperCase();
  if (/pre-?match/.test(naam)) {
    return /vrouwen/.test(naam) || /VROUWEN/.test(exploitatie)
      ? { template: "prematchvrouwen", reden: "pre-match in de taaknaam, Vrouwen" }
      : { template: "prematch", reden: "pre-match in de taaknaam" };
  }
  const opNaam: [RegExp, Template][] = [
    [/enqu[eê]te/, "enquete"],
    [/phoxy/, "phoxy"],
    [/\bo12\b/, "fcpsvo12"],
    [/\bo16\b/, "fcpsvo16"],
    [/psv play/, "psvplay"],
    [/soccer ?school|starclinic/, "soccerschool"],
    [/kidstour|stadiontour/, "tours"],
  ];
  for (const [patroon, template] of opNaam) {
    if (patroon.test(naam)) return { template, reden: "woord in de taaknaam" };
  }

  const opExploitatie: [RegExp, Template][] = [
    [/\bTICKETING\b/, "kaartverkoop"],
    [/\bMERCH\b/, "fanstore"],
    [/\bN?\.?BUSINESS\b/, "business"],
    [/\bPARTNER\b/, "partnerships"],
    [/\bSOCCERSCHOOL\b/, "soccerschool"],
    [/\bTOURS\b/, "tours"],
    [/\bPLAY\b/, "psvplay"],
  ];
  for (const [patroon, template] of opExploitatie) {
    if (patroon.test(exploitatie)) return { template, reden: `exploitatie ${exploitatie}` };
  }
  return null;
}

/** Het onderwerp-deel van de naam uit de taaknaam: zonder TEST, exploitatie en "E-mail". Leeg bij een template-taak. */
export function onderwerpUitTaaknaam(naam: string): string {
  const schoon = naam.replace(/^\s*(duplicate of|duplicaat van|kopie van|copy of)\s+/i, "");
  // Een template-taak (of een kopie ervan) zegt niets over deze mail: dan het onderwerp van de mail.
  if (/template|duplic/i.test(schoon)) return "";
  const delen = schoon
    .split("|")
    .map((d) => d.trim())
    .filter(Boolean)
    .filter((d) => !/^test$/i.test(d) && !/^(e-?mail|mail|mailing)$/i.test(d));
  // De eerste is meestal de exploitatie in hoofdletters (TICKETING, MKT, MIJN PSV+).
  if (delen.length > 1 && delen[0] === delen[0].toUpperCase()) delen.shift();
  return delen.map((d) => d.replace(/\s+-\s+/g, "-")).join(" ");
}

function korteOnderwerp(onderwerp: string): string {
  return onderwerp
    .replace(/^[^A-Za-z0-9À-ÿ]+/, "")
    .replace(/[^A-Za-z0-9À-ÿ!?.]+$/, "")
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s+-\s+/g, "-")
    .trim();
}

/**
 * De naam van de mailing. Normaal volgens de conventie
 * "[DATUM] [EXPLOITATIE] - [ONDERWERP] - [DMID]". In het testproject
 * "TEST [UNIEK] [TEMPLATE] - [ONDERWERP] - [DMID]": het unieke deel (uit het
 * ID van de Asana-taak) houdt kopieën van dezelfde testtaak uit elkaar, want
 * Maileon wil unieke namen. Te lang voor de 64 tekens uit de
 * API-documentatie? Dan wordt het onderwerp-deel ingekort, op een woordgrens.
 */
export function maakMailnaam(opties: {
  dueOn?: string;
  label: string;
  taaknaam: string;
  onderwerp?: string;
  dmid?: string;
  test: boolean;
  uniek?: string;
}): string {
  const datum = opties.dueOn?.match(/^\d{4}-\d{2}-\d{2}$/) ? opties.dueOn.replace(/-/g, ".") : "";
  const begin = opties.test
    ? `${["TEST", opties.uniek].filter(Boolean).join(" ")} ${opties.label} - `
    : `${datum ? `${datum} ` : ""}${opties.label} - `;
  const eind = opties.dmid ? ` - ${opties.dmid}` : "";
  let deel = onderwerpUitTaaknaam(opties.taaknaam) || korteOnderwerp(opties.onderwerp ?? "");
  const ruimte = NAAM_ADVIES - begin.length - eind.length;
  if (deel.length > ruimte && ruimte > 0) {
    const kort = deel.slice(0, ruimte + 1).replace(/[\s-]+[^\s-]*$/, "").trim();
    deel = kort || deel.split(/[\s-]/)[0];
  }
  return `${begin}${deel}${eind}`;
}

/* ---------- Opzet per template ---------- */

function metTitelInTekst(b: BlokOpzet): BlokOpzet {
  if (!b.titel) return b;
  const { titel, ...rest } = b;
  return { ...rest, content: b.content ? `<b>${titel}</b><br>${b.content}` : `<b>${titel}</b>` };
}

/** Haalt de eerste knop uit de blokken: voor templates met een eigen CTA (Enquête, Phoxy). */
function eersteKnop(blokken: BlokOpzet[]): { knop: { label: string; url: string } | null; blokken: BlokOpzet[] } {
  const i = blokken.findIndex((b) => b.heeftCta);
  if (i < 0) return { knop: null, blokken };
  const knop = { label: blokken[i].ctaLabel, url: blokken[i].ctaUrl };
  const rest = blokken
    .map((b, j) => (j === i ? { ...b, heeftCta: false, ctaLabel: "", ctaUrl: "" } : b))
    .filter((b) => b.content || b.heeftCta);
  return { knop, blokken: rest };
}

function bouwOpzet(
  template: Template,
  basis: Omit<MailOpzet, "template" | "blocks">,
  copy: CopyUitkomst,
  ctaLink: string,
  heroAlt: string,
  letOp: (tekst: string) => void,
  nodig: (tekst: string) => void
): MailOpzet {
  const opzet: MailOpzet = { ...basis, template, blocks: [] };

  switch (template) {
    case "kaartverkoop":
      // Het enige template dat een titel boven een blok kent.
      opzet.blocks = copy.blocks;
      break;

    case "prematch":
    case "prematchvrouwen": {
      opzet.prematchBlocks = copy.blocks.map((b, i) => ({
        type: "content",
        bg: i % 2 ? "lichtgrijs" : "wit",
        titel: b.titel ?? "",
        tekst: b.content,
        heeftCta: b.heeftCta,
        ctaLabel: b.ctaLabel,
        ctaUrl: b.ctaUrl,
        imageUrl: "",
        imageAlt: b.titel || heroAlt,
        imageLink: b.ctaUrl || ctaLink,
      }));
      if (ctaLink) {
        opzet.prematchHeeftCta = true;
        opzet.prematchCtaUrl = ctaLink;
      }
      if (copy.blocks.some((b) => !b.titel)) {
        nodig("Pre-match: elk blok heeft een titel nodig. Zet boven elke alinea een korte regel zonder punt.");
      }
      // De beelden per blok meldt de controle van de Mail Builder (als "let op").
      break;
    }

    case "psvplay": {
      const tekst = copy.blocks.map(metTitelInTekst).map((b) => b.content).filter(Boolean);
      if (tekst.length) opzet.psvplayIntroText = tekst.join("<br><br>");
      const knoppen = copy.blocks.filter((b) => b.heeftCta);
      const [een, twee] = knoppen;
      if (een) Object.assign(opzet, { psvplayCta1Label: een.ctaLabel, psvplayCta1Url: een.ctaUrl });
      else if (ctaLink) opzet.psvplayCta1Url = ctaLink;
      if (twee) Object.assign(opzet, { psvplayCta2Label: twee.ctaLabel, psvplayCta2Url: twee.ctaUrl });
      letOp("PSV Play: titels en links van de video's staan nog op de standaard van het template. Pas ze aan in de Mail Builder; de beelden kunnen als bijlage (video-1.jpg, video-2.jpg, …).");
      break;
    }

    case "enquete": {
      const { knop, blokken } = eersteKnop(copy.blocks.map(metTitelInTekst));
      opzet.blocks = blokken;
      if (knop) Object.assign(opzet, { enqueteCtaLabel: knop.label, enqueteCtaUrl: knop.url });
      else if (ctaLink) opzet.enqueteCtaUrl = ctaLink;
      else nodig("Enquête: de link naar het onderzoek ontbreekt.");
      break;
    }

    case "phoxy": {
      const { knop, blokken } = eersteKnop(copy.blocks.map(metTitelInTekst));
      opzet.blocks = blokken;
      const url = knop?.url || ctaLink;
      if (url) opzet.phoxyCtaUrl = url;
      else nodig("Phoxy: de link onder de knop ontbreekt.");
      break;
    }

    default:
      // FANstore, Business, Partnerships, Soccer School, Tours, FC PSV: tekstblokken, titel vet in de tekst.
      opzet.blocks = copy.blocks.map(metTitelInTekst);
  }
  return opzet;
}

/* ---------- Alles samen ---------- */

const PLACEHOLDER = /<\s*[A-Za-z][A-Za-z _-]{2,40}\s*>|\{(?!VOORNAAM\})[A-Z][A-Z _-]{2,40}\}/g;
const ONDERWERP_MOBIEL = 50;

/**
 * Zet een taak met content brief om in een opzet voor de Mail Builder, met de
 * punten die opvallen. `uniek` (in het testproject: een stuk van het ID van de
 * taak) maakt de naam van de mailing uniek.
 */
export function briefNaarMail(taak: TaakInvoer, opties: { test: boolean; vandaag?: string; uniek?: string }): BriefUitkomst {
  const velden = leesBrief(taak.notes);
  const punten: Punt[] = [];
  const nodig = (tekst: string) => punten.push({ soort: "nodig", tekst });
  const letOp = (tekst: string) => punten.push({ soort: "let-op", tekst });

  if (!velden.gevonden) nodig("Geen content brief gevonden in de beschrijving van de taak.");

  const keuze = kiesTemplate(taak);
  if (!keuze) {
    nodig(
      `Onbekend welk template het wordt. Zet een regel "Template: …" in de beschrijving (${Object.values(TEMPLATES)
        .map((t) => t.label)
        .join(", ")}).`
    );
  } else if (!TEMPLATES[keuze.template].inKeuzelijst) {
    letOp(`Template ${TEMPLATES[keuze.template].label} staat in de Mail Builder tijdelijk uit. Controleer de opmaak in het voorbeeld.`);
  }

  const dmid = dmidVan(taak);
  if (!dmid) letOp("Geen DMID gevonden.");

  if (!taak.dueOn) nodig("Verzenddatum ontbreekt: zet de deadline van de taak.");
  else if (opties.vandaag && taak.dueOn < opties.vandaag) letOp(`De verzenddatum (${taak.dueOn}) ligt in het verleden.`);

  if (!velden.onderwerp) nodig("Onderwerp ontbreekt.");
  else if (velden.onderwerp.length > ONDERWERP_MOBIEL) letOp(`Onderwerp is ${velden.onderwerp.length} tekens; op mobiel zie je er ongeveer 40 tot 50.`);
  if (!velden.snippet) letOp("Snippet (preview-tekst) ontbreekt.");
  if (!velden.copy) nodig("Copy ontbreekt.");

  if (!velden.doelgroep) nodig("Doelgroep ontbreekt.");
  else if (/sharepoint\.com|onedrive|1drv\.ms/i.test(velden.doelgroep)) {
    letOp("De doelgroep staat op SharePoint of OneDrive; daar kan PSV Tools niet bij. Kies de doelgroep in Maileon.");
  }
  if (!velden.optIn) letOp("Opt-in is leeg. Voor een servicemail klopt dat; anders hoort er een preference-regel op de doelgroep.");

  if (velden.dynamisch.keuze === "onbekend" && velden.dynamisch.velden.length) {
    letOp(`"Dynamic content?" staat nog op "Ja / Nee"; gelezen als ja, omdat er velden genoemd zijn.`);
  } else if (velden.dynamisch.keuze === "onbekend") {
    letOp(`"Dynamic content?" staat nog op "Ja / Nee".`);
  }

  if (/\{NAAM OPT-IN\}/i.test(velden.footer)) nodig('Footer: "{NAAM OPT-IN}" is nog niet ingevuld.');

  const placeholders = [...new Set([...`${velden.onderwerp}\n${velden.snippet}\n${velden.copy}`.matchAll(PLACEHOLDER)].map((m) => m[0]))];
  if (placeholders.length) nodig(`Nog in te vullen: ${placeholders.join(", ")}.`);

  // Een header als bijlage (header.jpg) haalt `zetBeelden` weg; deze melding gaat dan weg.
  if (velden.header) letOp(HEADER_LINK_PUNT);

  const copy = copyNaarBlokken(velden.copy);
  for (const veld of copy.onbekendeVelden) nodig(`Dynamisch veld "${veld}": de naam in Maileon is onbekend. Staat nu als [onbekend veld] in de mail.`);
  for (const veld of copy.teControlerenVelden) letOp(`Dynamisch veld "${veld}": controleer de naam in Maileon.`);
  // Pre-match en PSV Play hebben geen aanhef.
  const zonderAanhef = keuze && ["prematch", "prematchvrouwen", "psvplay"].includes(keuze.template);
  if (velden.copy && !copy.aanhef && !zonderAanhef) letOp("Geen aanhef in de copy; de standaardaanhef van het template staat erin.");
  if (velden.copy && !copy.blocks.some((b) => b.heeftCta)) letOp("Geen knop gevonden in de copy (een regel als \"Button: TEKST: link\").");

  let opzet: MailOpzet | null = null;
  if (keuze) {
    // Alt-tekst van de header: het onderwerp, zonder emoji vooraan of achteraan.
    const heroAlt = velden.onderwerp.replace(/^[^A-Za-z0-9À-ÿ]+/, "").replace(/[^A-Za-z0-9À-ÿ!?.]+$/, "").trim();
    const basis: Omit<MailOpzet, "template" | "blocks"> = {
      ...(dmid && { dmid }),
      mailNaam: maakMailnaam({
        dueOn: taak.dueOn,
        label: TEMPLATES[keuze.template].label,
        taaknaam: taak.naam,
        onderwerp: velden.onderwerp,
        dmid,
        test: opties.test,
        uniek: opties.uniek,
      }),
      preheaderTekst: velden.snippet,
      utmCampaign: dmid ? dmid.toLowerCase() : "",
      ...(velden.ctaLink && { heroLink: velden.ctaLink }),
      ...(heroAlt && { heroAlt }),
      ...(copy.aanhef && { aanhefText: copy.aanhef }),
      heeftAfsluitRegel: Boolean(copy.afsluiting),
      afsluitRegel: copy.afsluiting ?? "",
      ...(velden.footer && { disclaimerTekst: velden.footer }),
    };
    opzet = bouwOpzet(keuze.template, basis, copy, velden.ctaLink, heroAlt, letOp, nodig);
  }

  return { velden, opzet, onderwerp: velden.onderwerp, punten };
}
