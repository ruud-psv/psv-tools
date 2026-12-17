import { NAAM_ADVIES } from "@/lib/maileon/concept-naam";
import { TE_VULLEN, templateKern } from "@/lib/maileon/template-naam";
import type { Template } from "@/lib/mail-builder/html";
import { metSlotteken, verbeterTekens, type Wijziging } from "@/lib/taal/verbeter";

import { HEADER_LINK_PUNT } from "./beelden";
import { mislukteFeedbackPunt, pasAanpassingenToe, type Aanpassing, type BronTekst, type Mislukt } from "./feedback-tekst";
import { LINK, SCHUIN_AAN, SCHUIN_UIT, VET_AAN, VET_UIT, htmlNaarBrief, isAdres, leesbareTekst, zonderOpmaak } from "./rijke-tekst";

/**
 * Een content brief uit Asana omzetten naar een opzet voor de Mail Builder,
 * voor elk template dat de Mail Builder kent. Zonder AI: vaste regels op het
 * sjabloon van de content brief ("💻 CONTENT BRIEF" met Doelgroepen,
 * Onderwerp, Snippet, Copy, Footer, Header). De tekst blijft wat de aanvrager
 * schreef, op echte fouten en de huisstijl na (spaties, leestekens, bedragen,
 * namen; `lib/taal/`): die verbetert PSV Tools, en de punten zeggen wat er
 * veranderde. De opbouw (blokken, titels, knoppen, opsommingen) wordt
 * afgeleid. Wat niet zeker is, komt in de punten, zodat Digital het ziet.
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
  /** De eerste link achter "Link / URL CTA" of "Links". */
  ctaLink: string;
  /** Alle links daar, op volgorde: knoppen zonder eigen link krijgen ze in die volgorde. */
  ctaLinks: string[];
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
  /**
   * De blokken uit de copy met de titel apart, voor elk template. Een template
   * uit Maileon gebruikt deze (`lib/maileon/template-vullen.ts`); de Mail
   * Builder niet.
   */
  copyBlokken?: BlokOpzet[];
  /**
   * Het template zoals de brief het noemt ("Kaartverkoop Vrouwen"), als dat
   * een variant is van `template`: een template uit Maileon met die naam gaat
   * dan voor. De regels blijven die van `template`.
   */
  templateNaam?: string;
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
  /** "verbeterd": PSV Tools heeft een taalfout in de mail verbeterd (de brief in Asana blijft zoals hij is). */
  soort: "nodig" | "let-op" | "verbeterd";
  tekst: string;
}

export interface BriefUitkomst {
  velden: BriefVelden;
  /** `null` als niet te bepalen is welk template het wordt. */
  opzet: MailOpzet | null;
  onderwerp: string;
  punten: Punt[];
  /** Bijlagen die in de rij "Beeld" van de Creative Brief staan (de foto voor B&D): geen header. */
  beeldenInBrief: string[];
  /** De link achter "Link / URL CTA", voor knoppen zonder eigen link. */
  ctaLink: string;
  /**
   * De tekst die feedback mag aanpassen, zoals hij in de brief staat (met
   * eerdere feedback erin, vóór de taalregels): wat Claude bij nieuwe
   * feedback leest (`lib/asana/feedback.ts`).
   */
  bron: BronTekst;
  /** Feedback van eerder (`opties.aanpassingen`) die niet meer op de brief past. */
  feedbackMislukt: Mislukt[];
}

export interface TaakInvoer {
  naam: string;
  /** De beschrijving als platte tekst. */
  notes: string;
  /** De beschrijving met opmaak (`html_notes`); als die er is, leest de brief daaruit. */
  htmlNotes?: string;
  dueOn?: string;
  /** Custom fields als naam → waarde; in het testproject leeg. */
  velden?: Record<string, string>;
}

/* ---------- De brief lezen ---------- */

type Sleutel = "doelgroep" | "optIn" | "cta" | "dynamisch" | "onderwerp" | "snippet" | "copy" | "footer" | "header" | "negeer";

/**
 * Het begin van de brief voor Digital, in de sjablonen die in gebruik zijn:
 * "Content brief", "Briefing Digital", en "Briefing MI" (FANclub en Phoxy
 * Club, met de copy verderop onder "Briefing voor copy").
 */
const BRIEF_BEGIN = /content brief|briefing digital|briefing mi\b/i;

/**
 * "bd" is een stuk dat niet in de mail hoort: de brief voor Brand & Design
 * ("🖼️ CREATIVE BRIEF" of "🖼️ Briefing B&D", met een eigen kopje Copy voor
 * de tekst op de header), en in "Briefing MI" de stukken "Voor marketeer" en
 * "Briefing Typeform". Een sjabloon met daarna nog "Briefing voor copy" gaat
 * daar weer verder ("hervat").
 */
function labelVan(regel: string): Sleutel | "bd" | "hervat" | null {
  const r = zonderOpmaak(regel).trim().toLowerCase();
  if (!r) return null;
  if (r.includes("creative brief") || r.includes("briefing b&d")) return "bd";
  if (r.includes("voor marketeer") || r.includes("briefing typeform")) return "bd";
  if (r.includes("briefing voor copy")) return "hervat";
  if (r.startsWith("datum verzending") || r.startsWith("datum preview") || r.startsWith("is deze datum flexibel")) return "negeer";
  if (r === "doelgroepen" || r === "doelgroep") return "doelgroep";
  if (r.startsWith("opt-in")) return "optIn";
  if (r.startsWith("link / url cta") || r === "links" || r === "link") return "cta";
  if (r.startsWith("dynamic content")) return "dynamisch";
  if (r === "dmid" || /^dmid\s*:/.test(r)) return "negeer";
  if (r === "extra" || r.startsWith("input typeform")) return "negeer";
  if (r.startsWith("copy (briefing)")) return "negeer";
  if (r === "onderwerp") return "onderwerp";
  if (r === "snippet") return "snippet";
  if (r === "copy") return "copy";
  if (r === "footer") return "footer";
  if (r === "header") return "header";
  return null;
}

const SCHEIDING = /^\s*-{5,}\s*$/;
/** "Zie hieronder" bij Copy in de tabel van "Briefing MI": de copy staat verderop. */
const VERWIJZING = /^\s*zie\s+(hier)?(onder|beneden)\b/i;

/** Een afbeelding in de beschrijving, zoals Asana (en `htmlNaarBrief`) hem als tekst schrijft: een link naar de bijlage. */
const ASANA_BEELD = /https:\/\/app\.asana\.com\/app\/asana\/-\/get_asset\?asset_id=(\d+)/g;
/** Een kopje in de tabel van de Creative Brief: daar houdt de rij "Beeld" op. */
const BD_KOPJE = /^(asset|afzender|copy|cta|extra|pop-?up|header|formaat|afmeting|kanaal|deadline)\b/i;

/**
 * De afbeeldingen in de rij "Beeld" van de Creative Brief: de foto waar B&D
 * het ontwerp mee maakt, dus nooit de header. Een afbeelding elders in de
 * beschrijving (in de copy, onder "Header", onderaan) kan wel de header
 * worden: zo plakken aanvragers het ontwerp er ook in.
 */
export function fotosVoorBd(tekst: string): string[] {
  const uit: string[] = [];
  let inBeeld = false;
  for (const regel of tekst.replace(/\r\n?/g, "\n").split("\n")) {
    const plat = zonderOpmaak(regel);
    const rest = plat.replace(ASANA_BEELD, "").trim();
    if (/^beeld/i.test(rest)) inBeeld = true;
    else if (rest && (SCHEIDING.test(rest) || labelVan(rest) || (rest.length <= 40 && BD_KOPJE.test(rest)))) inBeeld = false;
    if (inBeeld) uit.push(...[...plat.matchAll(ASANA_BEELD)].map((m) => m[1]));
  }
  return [...new Set(uit)];
}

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

/**
 * Haalt de velden uit de content brief in de beschrijving van de taak. De
 * tekst mag opmaak-tekens bevatten (`htmlNaarBrief`): die blijven in de copy
 * staan; de andere velden komen zonder opmaak.
 */
export function leesBrief(notes: string): BriefVelden {
  const regels = notes.replace(/\r\n?/g, "\n").replace(/ /g, " ").split("\n");
  const start = regels.findIndex((r) => BRIEF_BEGIN.test(zonderOpmaak(r)));
  const delen: Partial<Record<Sleutel, string[]>> = {};
  let huidig: Sleutel | null = null;
  let templateNaamVolgt = false;
  let inBriefBd = false;

  for (const metBeeld of regels.slice(start + 1)) {
    // Een ingevoegde afbeelding is een bijlage (de header of de foto voor B&D), geen tekst: de link gaat eruit.
    const regel = metBeeld.replace(ASANA_BEELD, "");
    if (regel !== metBeeld && !leesbareTekst(regel).trim()) continue;
    const label = labelVan(regel);
    if (label === "bd" || label === "hervat") {
      inBriefBd = label === "bd";
      huidig = null;
      continue;
    }
    if (inBriefBd) continue;
    // Het template hoort bij geen ander veld: de regel weg, en onder een los kopje "Template" ook de naam eronder.
    const template = templateRegel(zonderOpmaak(regel));
    if (template) {
      templateNaamVolgt = template === "kopje";
      continue;
    }
    if (templateNaamVolgt && zonderOpmaak(regel).trim() && !SCHEIDING.test(zonderOpmaak(regel))) {
      templateNaamVolgt = false;
      if (!label) continue;
    }
    if (label) {
      huidig = label;
      delen[label] = delen[label] ?? [];
      continue;
    }
    if (!huidig || huidig === "negeer") continue;
    const plat = zonderOpmaak(regel);
    if (SCHEIDING.test(plat) || VERWIJZING.test(plat) || /^\s*controleer vóór/i.test(plat)) continue;
    delen[huidig]!.push(huidig === "copy" ? regel : plat);
  }

  const copyRegels = delen.copy ?? [];
  const leeg = (r: string) => !leesbareTekst(r).trim();
  while (copyRegels.length && leeg(copyRegels[0])) copyRegels.shift();
  while (copyRegels.length && leeg(copyRegels[copyRegels.length - 1])) copyRegels.pop();

  const ctaLinks = alleLinks(schoneRegels(delen.cta ?? []));
  return {
    gevonden: start >= 0,
    doelgroep: schoneRegels(delen.doelgroep ?? []),
    optIn: schoneRegels(delen.optIn ?? []),
    ctaLink: ctaLinks[0] ?? "",
    ctaLinks,
    dynamisch: leesDynamisch(schoneRegels(delen.dynamisch ?? [])),
    onderwerp: schoneRegels(delen.onderwerp ?? []).replace(/\n/g, " "),
    snippet: schoneRegels(delen.snippet ?? []).replace(/\n/g, " "),
    copy: copyRegels.map((r) => (leeg(r) ? "" : r.replace(/\s+$/, ""))).join("\n"),
    footer: schoneRegels(delen.footer ?? []).replace(/\n/g, " "),
    header: schoneRegels(delen.header ?? []),
  };
}

/** Een adres zonder http(s) en www, zoals "psv.nl/pokemongo". */
const KAAL_ADRES = /\b(?:[a-z0-9-]+\.)+(?:nl|com|eu|org|net|be|de|tv|app)\b(?:\/[^\s<>"]*)?/i;

/** De links in een tekst, op volgorde; een adres zonder http(s) krijgt https://. Geen e-mailadressen. */
function alleLinks(tekst: string): string[] {
  const patroon = new RegExp(String.raw`(?:https?:\/\/|www\.)[^\s<>"]+|${KAAL_ADRES.source}`, "gi");
  const uit: string[] = [];
  for (const m of tekst.matchAll(patroon)) {
    if (tekst[m.index - 1] === "@") continue;
    const url = m[0].replace(/[.,;)]+$/, "");
    const adres = /^(https?:\/\/|www\.)/i.test(url) ? url : `https://${url}`;
    if (!uit.includes(adres)) uit.push(adres);
  }
  return uit;
}

/* ---------- Copy naar blokken ---------- */

function escapeHtml(tekst: string): string {
  return tekst.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const ADRES = String.raw`(?:https?:\/\/|www\.)\S+`;
/** "Button: LABEL: url", "Knop: LABEL: url" of "LABEL: url" (zoals "Bestel tickets!: www.psv.nl/…"). */
const KNOP = new RegExp(String.raw`^\s*(?:(?:button|knop|cta)(?:\s*\d{1,2})?\s*:\s*)?([^:]{1,50}?)\s*:\s*(${ADRES})\s*$`, "i");
/**
 * "Button: LABEL https://…": de link met een spatie direct achter het label, zonder dubbele punt.
 * Moet vóór `KNOP_MET_PLEK`, anders wordt "https" deel van het label en "//…" de plek.
 */
const KNOP_LINK_ERACHTER = new RegExp(String.raw`^\s*(?:button|knop|cta)(?:\s*\d{1,2})?\s*:\s*([^:]{1,50}?)\s*[→»>]?\s+(${ADRES})\s*$`, "i");
/** "<SCOOR TICKETS: > url": een dubbele punt tussen de haken of een link erachter; "<KORTINGSCODE>" is geen knop. */
const KNOP_HAKEN = /^\s*<\s*([^<>:]{1,50}?)\s*(:)?\s*>\s*:?\s*(\S+)?\s*$/;
/** "[SHOP NU]", met of zonder link erachter. */
const KNOP_BLOKHAKEN = /^\s*\[\s*([^[\]]{1,50}?)\s*\]\s*:?\s*(\S+)?\s*$/;
/**
 * "Button: LABEL: psv.nl/…" (een adres zonder http of www), of "Button: LABEL: (link enquete)": een plek
 * voor de link die nog moet komen. Dan krijgt de knop de link van "Link / URL CTA", met een "let op".
 */
const KNOP_MET_PLEK = /^\s*(?:button|knop|cta)(?:\s*\d{1,2})?\s*:\s*([^():]{1,50}?)\s*:\s*(\S.{0,80}?)\s*$/i;
/** "(Knop: GO GO GO)" of "Button: Scoor tickets!:", met de link op de regel eronder ("Link: psv.nl/…") of achter "Link / URL CTA". */
const KNOP_LOS = /^\s*\(?\s*(?:button|knop|cta)(?:\s*\d{1,2})?\s*:\s*([^():]{1,50}?)\s*:?\s*\)?\s*$/i;
const KNOP_LINK = /^\s*\(?\s*(?:link|url)\s*:\s*(\S+?)\s*\)?\s*$/i;
/**
 * "LINK FAQ > FC Twente" onder een knop: welke link erbij hoort, zonder adres. Geen tekst voor de
 * mail; de knop krijgt de link van "Link / URL CTA", met een "let op".
 */
const KNOP_LINK_PLEK = /^\s*[([]?\s*(?:link|url)\b[^.!?]{0,60}$/i;
/** "Scoor tickets Atlético Madrid! https://…", "SHOP NU → psv.nl/…": tekst met een uitroepteken, pijl of in hoofdletters, en een link erachter. */
const KNOP_ZONDER_DUBBELE_PUNT = /^\s*([^:]{2,50}?)\s*(!|→|»|>)?\s+(\S+)\s*$/;
/** "Bestel hier je tickets!:" zonder link erachter: een knop met de link achter "Link / URL CTA". */
const KNOP_UITROEP_LEEG = /^\s*([^:]{2,50}?!)\s*:\s*$/;
/** Tussen haken, maar geen knop: een plek voor een beeld of een veld. */
const GEEN_KNOP = /^(foto|afbeelding|beeld|image|video|gif|voornaam|achternaam|naam)$/i;

const DYNAMISCH = /^\s*dynamisch\s*:?\s*(.*)$/i;
const AANHEF = /^\s*(hi|hoi|hallo|beste|dag|lieve)\b[^.!?]{0,40}[,!]?\s*$/i;
const GROET = /^\s*(hi|hoi|hallo|beste|dag|lieve)\b/i;

/**
 * De aanhef van een fanmail: altijd met de voornaam. "Hi," en "Hi PSV-supporter,"
 * worden "Hi {VOORNAAM}", met het groetwoord uit de brief ("Hoi", "Hallo", …);
 * zonder aanhef in de brief "Hi {VOORNAAM}". De reserve "PSV-fan" voor wie
 * geen voornaam heeft, zet het template (`template-vullen.ts`, `html.ts`).
 */
export function fanAanhef(aanhef: string | undefined): string {
  if (aanhef && /\{(VOORNAAM|VOLLEDIGE NAAM)\}/.test(aanhef)) return aanhef;
  // Een andere plek ("Hoi <naam kind>,") is nog in te vullen: die blijft, de controle op placeholders meldt hem.
  if (aanhef && /&lt;|[<[({]/.test(aanhef)) return aanhef;
  const groet = aanhef?.match(GROET)?.[1] ?? "Hi";
  return `${groet} {VOORNAAM}`;
}

/** Tekst uit HTML die PSV Tools zelf escapete (zoals de aanhef), voor in een melding. */
function zonderHtml(html: string): string {
  return html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}
/**
 * De voornaam in de aanhef: "(voornaam)", "[voornaam]", "{voornaam}", of
 * "John" / "John Doe", de testpersoon uit het voorbeeld van Maileon, die
 * aanvragers overnemen uit een eerdere mail.
 */
const VOORNAAM_IN_AANHEF = /[([{<]\s*(?:voor)?naam\s*[)\]}>]|\bJohn(?:\s+Doe)?\b/i;
const AFSLUITING = /^\s*(met\s+)?((vriendelijke|sportieve|hartelijke|rood-witte)\s+)?groet(en)?\b/i;
/** Een slotzin als "Tot ziens in het Philips Stadion!" of "Tot in De Herdgang!": als laatste alinea de afsluitregel. */
const SLOTZIN =
  /^\s*(hopelijk\s+)?(tot\s+(ziens|snel|gauw|dan|straks|vanavond|morgen|later|volgende|in|bij|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag)\b|(we\s+)?zien\s+(we\s+)?(je|jullie|elkaar)\b)/i;

function isSlotzin(alinea: string[] | undefined): boolean {
  return alinea?.length === 1 && SLOTZIN.test(alinea[0]) && alinea[0].trim().length <= 80;
}

/** Een ondertekening onder de slotzin: "PSV", "Team PSV", "Het PSV-team", "PSV Vrouwen". Kort, zonder leesteken aan het eind. */
function isOndertekening(regel: string): boolean {
  const t = regel.trim();
  return t.length <= 40 && t.split(/\s+/).length <= 4 && !/[.!?:;,]$/.test(t) && /\bpsv\b|^team\s/i.test(t);
}

/**
 * Waar de afsluiting begint in de alinea's van de copy (elk als regels
 * leesbare tekst), of -1 zonder afsluiting:
 *
 * - bij de groet ("Met sportieve groet,") tot het eind, met een slotzin
 *   direct ervoor erbij;
 * - anders aan het eind: een slotzin ("Tot in De Herdgang!") en/of een
 *   ondertekening ("PSV"), als losse alinea's of samen in één.
 *
 * Gedeeld met de Mail Briefer, zodat de knoppen daar boven de afsluiting komen.
 */
export function afsluitingVanaf(alineas: string[][]): number {
  const groet = alineas.findIndex((a) => AFSLUITING.test(a[0] ?? ""));
  if (groet >= 0) return groet > 0 && isSlotzin(alineas[groet - 1]) ? groet - 1 : groet;
  const n = alineas.length;
  const laatste = alineas[n - 1];
  if (laatste?.length === 2 && isSlotzin(laatste.slice(0, 1)) && isOndertekening(laatste[1])) return n - 1;
  let vanaf = n;
  if (laatste?.length === 1 && isOndertekening(laatste[0])) vanaf--;
  if (isSlotzin(alineas[vanaf - 1])) vanaf--;
  return vanaf < n ? vanaf : -1;
}
const OPSOMMING = /^\s*[-•*·]\s+/;
/** Hetzelfde, met opmaak-tekens ervoor (een cursieve opsomming). */
const OPSOMMING_MET_OPMAAK = /^([\s-]*)[-•*·]\s+/;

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
    if (!leesbareTekst(regel).trim()) {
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
  const plat = leesbareTekst(regel);
  return /^(\s{2,}|\t)/.test(plat) || OPSOMMING.test(plat);
}

/** Een adres zoals het in de mail komt: zonder leestekens erachter, en met https:// als het er niet staat. */
function schoonAdres(url: string): string {
  const u = url.trim().replace(/[.,;)]+$/, "");
  return /^(https?:\/\/|www\.|mailto:)/i.test(u) || !u ? u : `https://${u}`;
}

interface Knop {
  label: string;
  /** Leeg als de knop geen eigen link heeft: dan krijgt hij er een van "Link / URL CTA". */
  url: string;
  /** Wat er op de plek van de link staat als dat geen adres is, zoals "(link enquete)". */
  plek?: string;
  /** Hoeveel regels de knop beslaat ("(Knop: …)" met "Link: …" eronder: twee). */
  regels: number;
}

/**
 * Een knop in de copy, in een van de vormen die aanvragers gebruiken:
 *
 * - een link met eigen tekst, alleen op de regel (in de opgemaakte brief);
 * - "Button: LABEL: url", "Knop: LABEL: url" of "LABEL: url";
 * - "Button: LABEL url", zonder dubbele punt voor de link;
 * - "Button: LABEL: (link enquete)", met een plek voor de link;
 * - "<LABEL: > url";
 * - "[LABEL]", met of zonder link erachter;
 * - "(Knop: LABEL)" of "Button: LABEL:", met "Link: url" op de regel eronder;
 * - "LABEL! url", "LABEL → url" of "LABEL IN HOOFDLETTERS url";
 * - "LABEL!:" zonder link.
 *
 * Zonder eigen link is `url` leeg; `copyNaarBlokken` zet er dan een link van
 * "Link / URL CTA" onder.
 */
function knopIn(regels: string[], i: number): Knop | null {
  const regel = regels[i];
  const zonderVet = regel.replace(/[-]/g, "").trim();

  // Een link met eigen tekst, eventueel na "Button:" of "Knop:".
  const link = zonderVet.match(/^(?:(?:button|knop|cta)(?:\s*\d{1,2})?\s*:\s*)?[\s→>»-]*([^]*)([^]*)[\s.!]*$/i);
  if (link) {
    const tekst = link[2].trim().replace(/[:\s]+$/, "");
    return tekst && !isAdres(tekst) ? { label: tekst, url: schoonAdres(link[1]), regels: 1 } : null;
  }

  // De andere vormen op de tekst, met een link als zijn adres.
  const plat = zonderOpmaak(regel).trim();
  const metAdres = plat.match(KNOP);
  if (metAdres) return { label: metAdres[1], url: schoonAdres(metAdres[2]), regels: 1 };

  const linkErachter = plat.match(KNOP_LINK_ERACHTER);
  if (linkErachter) return { label: linkErachter[1], url: schoonAdres(linkErachter[2]), regels: 1 };

  const metPlek = plat.match(KNOP_MET_PLEK);
  if (metPlek) {
    const [, label, plek] = metPlek;
    return isAdres(plek) ? { label, url: schoonAdres(plek), regels: 1 } : { label, url: "", plek, regels: 1 };
  }

  const zonderPunt = plat.match(KNOP_ZONDER_DUBBELE_PUNT);
  if (zonderPunt && isAdres(zonderPunt[3])) {
    const [, tekst, teken] = zonderPunt;
    const hoofdletters = /\p{Lu}/u.test(tekst) && tekst === tekst.toUpperCase();
    if (teken || hoofdletters) return { label: teken === "!" ? `${tekst}!` : tekst, url: schoonAdres(zonderPunt[3]), regels: 1 };
  }

  const uitroep = plat.match(KNOP_UITROEP_LEEG);
  if (uitroep) return { label: uitroep[1], url: "", regels: 1 };

  const haken = plat.match(KNOP_HAKEN);
  if (haken && (haken[2] || haken[3]) && (!haken[3] || isAdres(haken[3]))) {
    return { label: haken[1], url: haken[3] ? schoonAdres(haken[3]) : "", regels: 1 };
  }

  const blokhaken = plat.match(KNOP_BLOKHAKEN);
  if (blokhaken && !GEEN_KNOP.test(blokhaken[1].trim()) && (!blokhaken[2] || isAdres(blokhaken[2]))) {
    return { label: blokhaken[1], url: blokhaken[2] ? schoonAdres(blokhaken[2]) : "", regels: 1 };
  }

  const los = plat.match(KNOP_LOS);
  if (los) {
    const onder = regels[i + 1] !== undefined ? zonderOpmaak(regels[i + 1]).trim() : "";
    const volgende = onder.match(KNOP_LINK);
    if (volgende && isAdres(volgende[1])) return { label: los[1], url: schoonAdres(volgende[1]), regels: 2 };
    if (KNOP_LINK_PLEK.test(onder) && alleLinks(onder).length === 0) return { label: los[1], url: "", plek: onder, regels: 2 };
    return { label: los[1], url: "", regels: 1 };
  }
  return null;
}

function isTitel(alinea: string[]): boolean {
  if (alinea.length < 2) return false;
  const t = leesbareTekst(alinea[0]).trim();
  return t.length <= 60 && !/[.!?:;,]$/.test(t) && !knopIn(alinea, 0) && !DYNAMISCH.test(t) && !isOpsomming(alinea[0]);
}

/** Eén regel als HTML: tekst ge-escaped, opmaak-tekens als <b>, <i> en <a> (kleur en tracking zet de Mail Builder). */
function regelHtml(regel: string): string {
  return escapeHtml(regel)
    .replace(LINK, (_, url: string, tekst: string) => `<a href="${url}">${tekst.trim() || url}</a>`)
    .replaceAll(VET_AAN, "<b>")
    .replaceAll(VET_UIT, "</b>")
    .replaceAll(SCHUIN_AAN, "<i>")
    .replaceAll(SCHUIN_UIT, "</i>");
}

/** Sluit <b> en <i> die open blijven (vet over meer alinea's) en laat losse sluittags weg. */
function sluitOpmaak(html: string): string {
  const open = { b: 0, i: 0 };
  const uit = html.replace(/<(\/?)(b|i)>/g, (tag, sluit: string, soort: "b" | "i") => {
    if (!sluit) {
      open[soort]++;
      return tag;
    }
    if (!open[soort]) return "";
    open[soort]--;
    return tag;
  });
  return uit + "</i>".repeat(open.i) + "</b>".repeat(open.b);
}

function regelsHtml(regels: string[]): string {
  // Eén regel die met "*" begint, is een voetnoot ("* Zet de tickets op je eigen naam …"), geen opsomming.
  const voetnoot = regels.length === 1 && /^\s*\*/.test(leesbareTekst(regels[0]));
  return sluitOpmaak(
    regels
      .map((r) => (isOpsomming(r) && !voetnoot ? `• ${regelHtml(r.replace(OPSOMMING_MET_OPMAAK, "$1").trim())}` : regelHtml(r.trim())))
      .join("<br>")
  );
}

export interface CopyUitkomst {
  aanhef?: string;
  blocks: BlokOpzet[];
  afsluiting?: string;
  onbekendeVelden: string[];
  teControlerenVelden: string[];
  /** Knoppen zonder link (geen link in de copy en geen "Link / URL CTA"). */
  knoppenZonderLink: string[];
  /** Knoppen zonder eigen link die een link van "Link / URL CTA" kregen, als daar meer dan één stond. */
  knoppenOpVolgorde: { label: string; url: string; n: number }[];
  /** Knoppen met een plek voor de link ("(link enquete)") die de link van "Link / URL CTA" kregen. */
  knoppenMetPlek: { label: string; plek: string; url: string }[];
  /** De copy zonder knoppen en dynamische velden: daarin zoekt de controle naar placeholders. */
  tekst: string;
  /** Punten en dubbele punten die PSV Tools achter een alinea zette (`metSlotteken`). */
  verbeteringen: Wijziging[];
}

/**
 * Zet de copy om in aanhef, blokken en afsluiting voor het kaartverkoop-template.
 * De link(s) uit "Link / URL CTA" gaan onder knoppen zonder eigen link: de
 * eerste knop de eerste link, de tweede de tweede, en zo verder; zijn er meer
 * knoppen dan links, dan de eerste link.
 */
export function copyNaarBlokken(copy: string, ctaLinks: string | string[] = []): CopyUitkomst {
  const links = (Array.isArray(ctaLinks) ? ctaLinks : [ctaLinks]).filter(Boolean);
  let zonderLink = 0;
  const delen = alineas(copy);
  const uit: CopyUitkomst = {
    blocks: [],
    onbekendeVelden: [],
    teControlerenVelden: [],
    knoppenZonderLink: [],
    knoppenOpVolgorde: [],
    knoppenMetPlek: [],
    tekst: "",
    verbeteringen: [],
  };
  const tekstRegels: string[] = [];

  // De aanhef: een alinea van één regel, of de eerste regel als die op een komma eindigt ("Hoi [voornaam],").
  const eerste = delen[0]?.[0] !== undefined ? leesbareTekst(delen[0][0]) : "";
  if (AANHEF.test(eerste) && (delen[0].length === 1 || /,\s*$/.test(eerste))) {
    if (delen[0].length === 1) delen.shift();
    else delen[0].shift();
    const aanhef = eerste
      .trim()
      .replace(/[,!]\s*$/, "")
      .replace(VOORNAAM_IN_AANHEF, "{VOORNAAM}");
    // Het template zet de aanhef als HTML in de mail: "<voornaam kind>" zou daar wegvallen.
    uit.aanhef = escapeHtml(aanhef);
    // Een andere plek dan de voornaam ("Hi <naam kind>,") meldt de controle op placeholders.
    tekstRegels.push(aanhef);
  }

  // De afsluiting: vanaf de groet, of een slotzin ("Tot in De Herdgang!") en ondertekening ("PSV") aan het eind.
  const vanaf = afsluitingVanaf(delen.map((a) => a.map(leesbareTekst)));
  const afsluiting = vanaf >= 0 ? delen.splice(vanaf) : [];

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
  const zetKnop = (label: string, eigenUrl: string, plek?: string) => {
    if (!blok || blok.heeftCta) {
      sluit();
      blok = nieuw();
    }
    const tekst = label.trim().replace(/^[<[(]+|[>\]):\s]+$/g, "").replace(/\s+!/g, "!").trim().toUpperCase();
    let url = eigenUrl;
    if (!url && links.length) {
      url = links[zonderLink] ?? links[0];
      if (plek) uit.knoppenMetPlek.push({ label: tekst, plek, url });
      else if (links.length > 1) uit.knoppenOpVolgorde.push({ label: tekst, url, n: links.indexOf(url) + 1 });
      zonderLink++;
    }
    blok.heeftCta = true;
    blok.ctaLabel = escapeHtml(tekst);
    blok.ctaUrl = url;
    if (!url) uit.knoppenZonderLink.push(tekst);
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

  /** Begint de alinea met een opsomming of dynamische velden? Dan krijgt de tekst ervoor een dubbele punt. */
  const isLijst = (alinea: string[] | undefined) =>
    Boolean(alinea?.length && (isOpsomming(alinea[0]) || DYNAMISCH.test(zonderOpmaak(alinea[0]))));

  for (const [n, alinea] of delen.entries()) {
    let regels = alinea;
    if (isTitel(alinea)) {
      sluit();
      blok = nieuw(escapeHtml(leesbareTekst(alinea[0]).trim()));
      regels = alinea.slice(1);
    }
    let tekst: string[] = [];
    // Een gewone alinea eindigt met een punt, of met een dubbele punt als er een lijst volgt. Niet na een opsomming.
    const spoel = (lijstErna: boolean) => {
      if (!tekst.length) return;
      const laatste = tekst.length - 1;
      if (!isOpsomming(tekst[laatste])) {
        const { regel, wijziging } = metSlotteken(tekst[laatste], lijstErna ? ":" : ".");
        tekst[laatste] = regel;
        if (wijziging) uit.verbeteringen.push(wijziging);
      }
      voegToe(regelsHtml(tekst));
      tekst = [];
    };
    for (let i = 0; i < regels.length; i++) {
      const knop = knopIn(regels, i);
      const dyn = zonderOpmaak(regels[i]).match(DYNAMISCH);
      if (knop) {
        spoel(false);
        zetKnop(knop.label, knop.url, knop.plek);
        i += knop.regels - 1;
      } else if (dyn) {
        spoel(true);
        voegToe(dynamischHtml(dyn[1]));
      } else {
        tekst.push(regels[i]);
        tekstRegels.push(leesbareTekst(regels[i]));
      }
    }
    spoel(isLijst(delen[n + 1]));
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
  if (afsluiting.length) {
    uit.afsluiting = afsluiting.map(regelsHtml).join("<br><br>");
    for (const alinea of afsluiting) tekstRegels.push(...alinea.map(leesbareTekst));
  }
  uit.tekst = tekstRegels.join("\n");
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
  // Varianten met een eigen template in Maileon (`templateNaam` in de opzet).
  kaartverkoopvrouwen: "kaartverkoop",
  psvkaartverkoopvrouwen: "kaartverkoop",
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

/**
 * Het template bij een naam uit Maileon ("TEMPLATE - Pre-match - PSV 1",
 * "TEMPLATE - Kaartverkoop Vrouwen"): het template van PSV Tools waarvan alle
 * woorden in de naam staan (zonder "TEMPLATE" en "PSV", `templateKern`), bij
 * meer kandidaten die met de meeste woorden. Staan er meer woorden in de naam,
 * dan is het een variant: de regels van het template, maar het eigen template
 * in Maileon (`templateNaam`). Alleen templates die PSV Tools in Maileon kan
 * vullen (`TE_VULLEN`). De Mail Briefer schrijft zo de naam uit Maileon in de
 * brief, en een nieuw template in de map werkt zonder aanpassing hier.
 */
export function templateUitMaileonNaam(naam: string): { template: Template; variant: boolean } | null {
  const woorden = templateKern(naam).split(" ").filter(Boolean);
  if (!woorden.length) return null;
  let beste: { template: Template; variant: boolean; woorden: number } | null = null;
  for (const template of TE_VULLEN) {
    const kern = templateKern(TEMPLATES[template].label).split(" ").filter(Boolean);
    if (!kern.length || !kern.every((w) => woorden.includes(w))) continue;
    if (!beste || kern.length > beste.woorden) beste = { template, variant: woorden.length > kern.length, woorden: kern.length };
  }
  return beste && { template: beste.template, variant: beste.variant };
}

/** Een bekende naam (`TEMPLATE_NAMEN`) of een naam uit Maileon. */
function templateVanBriefNaam(naam: string): Template | undefined {
  return templateVanNaam(naam) ?? templateUitMaileonNaam(naam)?.template;
}

/**
 * Varianten van een template met een eigen template in Maileon, maar de regels
 * van het template zelf. Een nieuwe variant: hier en in `TEMPLATE_NAMEN`.
 */
const VARIANTEN = new Set(["kaartverkoopvrouwen", "psvkaartverkoopvrouwen"]);

/**
 * Noemt de brief een variant ("Kaartverkoop Vrouwen", of een naam uit Maileon
 * met meer woorden dan het template) in plaats van het template zelf? Een
 * andere naam voor het template zelf ("Ticketing") is geen variant.
 */
function isVariant(naam: string): boolean {
  if (VARIANTEN.has(sleutelVan(naam))) return true;
  if (TEMPLATE_NAMEN[sleutelVan(naam)]) return false;
  return templateUitMaileonNaam(naam)?.variant ?? false;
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
      const template = templateVanBriefNaam(naam);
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
export function kiesTemplate(taak: TaakInvoer): { template: Template; reden: string; naam?: string } | null {
  const veld = Object.entries(taak.velden ?? {}).find(([naam]) => /template/i.test(naam))?.[1];
  const uitVeld = veld ? templateVanBriefNaam(veld) : undefined;
  if (veld && uitVeld) return { template: uitVeld, reden: `"Template: ${veld.trim()}"`, naam: veld.trim() };
  const uitNotes = templateUitNotes(taak.notes);
  if (uitNotes) return { template: uitNotes.template, reden: `"Template: ${uitNotes.naam}"`, naam: uitNotes.naam };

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
    // Op een spatie, zodat "PSV-Vitesse" heel blijft; zonder spatie op een streepje.
    const stuk = deel.slice(0, ruimte + 1);
    const opSpatie = /\s/.test(stuk.trim()) ? stuk.replace(/\s+\S*$/, "").trim() : "";
    const kort = opSpatie || stuk.replace(/[\s-]+[^\s-]*$/, "").trim();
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

  // Pre-match, PSV Play en Enquête hebben geen afsluitregel: dan komt de afsluiting onder de laatste tekst.
  if (copy.afsluiting && ["prematch", "prematchvrouwen", "psvplay", "enquete"].includes(template)) {
    const blocks = [...copy.blocks];
    const i = blocks.map((b) => Boolean(b.content)).lastIndexOf(true);
    if (i >= 0) blocks[i] = { ...blocks[i], content: `${blocks[i].content}<br><br>${copy.afsluiting}` };
    else blocks.push({ content: copy.afsluiting, blockBg: "wit", heeftCta: false, ctaLabel: "", ctaUrl: "" });
    copy = { ...copy, blocks, afsluiting: undefined };
    opzet.heeftAfsluitRegel = false;
    opzet.afsluitRegel = "";
  }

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

/**
 * Nog in te vullen: "<datum>", "{NAAM}", "XX maart", "(naam)" of "[voornaam]" buiten de aanhef,
 * "(.... zin over de uitslag)", "(link enquete)", en hoofdletters tussen haken: "(AANTAL)",
 * "[BEDRAG]", "(TBD)". Afkortingen als "(PSV)", "(SCC)" en "(KNVB)" niet: drie letters tellen
 * alleen als TBD, TBA of NNB, en bekende afkortingen van vier letters staan in de uitzondering.
 */
const PLACEHOLDER =
  /<\s*[A-Za-z][A-Za-z _-]{2,40}\s*>|\{(?!VOORNAAM\})[A-Z][A-Z _-]{2,40}\}|\bX{2,}\b|[([]\s*(?:[Vv]oor)?[Nn]aam\s*[)\]]|[([]\s*(?:\.{2,}|…)[^)\]]{0,80}[)\]]|[([]\s*[Ll]ink\b[^)\]]{0,40}[)\]]|[([]\s*(?!(?:KNVB|UEFA|FIFA|ESPN)\s*[)\]])(?:[A-Z]{4,}(?:[ _-][A-Z]{2,}){0,3}|TBD|TBA|NNB)\s*[)\]]/g;
const ONDERWERP_MOBIEL = 50;
/** De voornaam als plek in de tekst: "<voornaam>", "(naam)", "[voornaam]". */
const VOORNAAM_PLEK = /^[<([{]\s*(?:voor)?naam\s*[>)\]}]$/i;
/** Het lid- of relatienummer als plek in de footer: dat zet het template er al onder. */
const NUMMER_PLEK = /<\s*(?:lid|relatie|member)s?nummer\s*>/i;

const ENGELSE_WOORDEN = /\b(?:the|and|you|your|you're|we're|with|our|this|will|please|thanks|join|enjoy|get|see|from)\b/gi;
const NEDERLANDSE_WOORDEN = /\b(?:de|het|een|en|je|jij|jouw|met|voor|ons|onze|deze|wordt|naar|bij|van|zijn|niet)\b/gi;

/** Waar een taalverbetering zat, zoals de reactie het noemt. */
type TaalVeld = "onderwerp" | "snippet" | "copy" | "footer";
interface TaalWijziging extends Wijziging {
  veld: TaalVeld;
}

/** De taalverbeteringen als punten: één per regel, met de velden en hooguit twee voorbeelden. */
export function taalPunten(wijzigingen: TaalWijziging[]): Punt[] {
  const perRegel = new Map<string, TaalWijziging[]>();
  for (const w of wijzigingen) perRegel.set(w.regel, [...(perRegel.get(w.regel) ?? []), w]);
  return [...perRegel.values()].map((lijst) => {
    const velden = [...new Set(lijst.map((w) => w.veld))].join(", ");
    const voorbeelden = [...new Set(lijst.map((w) => w.fragment))].slice(0, 2);
    const rest = lijst.length - voorbeelden.length;
    const tekst = `${lijst[0].uitleg} (${velden}): ${voorbeelden.map((f) => `"${f}"`).join(" en ")}${rest > 0 ? `, en nog ${rest} keer` : ""}`;
    return { soort: "verbeterd" as const, tekst };
  });
}

/** Engelse copy: veel meer Engelse dan Nederlandse woordjes. */
export function lijktEngels(tekst: string): boolean {
  const engels = tekst.match(ENGELSE_WOORDEN)?.length ?? 0;
  const nederlands = tekst.match(NEDERLANDSE_WOORDEN)?.length ?? 0;
  return engels >= 8 && engels > 2 * nederlands;
}

/**
 * Zet een taak met content brief om in een opzet voor de Mail Builder, met de
 * punten die opvallen. `uniek` (in het testproject: een stuk van het ID van de
 * taak) maakt de naam van de mailing uniek.
 */
/** De tekst uit de brief die feedback mag aanpassen. */
function bronVan(velden: BriefVelden): BronTekst {
  return {
    onderwerp: velden.onderwerp,
    snippet: velden.snippet,
    copy: velden.copy,
    footer: velden.footer,
    links: velden.ctaLinks.join("\n"),
  };
}

/** De velden met de aangepaste tekst; zijn de links aangepast, dan opnieuw gelezen. */
function metBron(velden: BriefVelden, bron: BronTekst): BriefVelden {
  const links = bron.links === velden.ctaLinks.join("\n") ? velden.ctaLinks : alleLinks(bron.links);
  return {
    ...velden,
    onderwerp: bron.onderwerp.replace(/\s*\n\s*/g, " ").trim(),
    snippet: bron.snippet.replace(/\s*\n\s*/g, " ").trim(),
    copy: bron.copy,
    footer: bron.footer.replace(/\s*\n\s*/g, " ").trim(),
    ctaLinks: links,
    ctaLink: links[0] ?? "",
  };
}

/**
 * `opties.aanpassingen`: feedback die al verwerkt is (`lib/asana/feedback-tekst.ts`).
 * Die gaat over de tekst van de brief, vóór de taalregels, zodat de nieuwe
 * tekst dezelfde controles krijgt als de rest.
 */
export function briefNaarMail(
  taak: TaakInvoer,
  opties: { test: boolean; vandaag?: string; uniek?: string; aanpassingen?: readonly Aanpassing[] }
): BriefUitkomst {
  // De opgemaakte beschrijving als die er is: daarin staan de tekst op knoppen, doorgestreepte keuzes en vet.
  const bron = taak.htmlNotes?.trim() ? htmlNaarBrief(taak.htmlNotes) : { tekst: taak.notes, beeldenInTekst: [] };
  const uitBrief = leesBrief(bron.tekst);
  const feedback = opties.aanpassingen?.length ? pasAanpassingenToe(bronVan(uitBrief), opties.aanpassingen) : null;
  const gelezen = feedback ? metBron(uitBrief, feedback.bron) : uitBrief;
  // Taal, stap 1: echte fouten en huisstijl binnen de regels (`lib/taal/`). De opbouw blijft gelijk.
  const taal: TaalWijziging[] = [];
  const verbeter = (veld: TaalVeld, tekst: string) => {
    const uit = verbeterTekens(tekst);
    taal.push(...uit.wijzigingen.map((w) => ({ ...w, veld })));
    return uit.tekst;
  };
  const velden: BriefVelden = {
    ...gelezen,
    onderwerp: verbeter("onderwerp", gelezen.onderwerp),
    snippet: verbeter("snippet", gelezen.snippet),
    copy: verbeter("copy", gelezen.copy),
    footer: verbeter("footer", gelezen.footer),
  };
  const punten: Punt[] = [];
  const nodig = (tekst: string) => punten.push({ soort: "nodig", tekst });
  const letOp = (tekst: string) => punten.push({ soort: "let-op", tekst });

  if (!velden.gevonden) nodig("Geen content brief gevonden in de beschrijving van de taak.");
  for (const m of feedback?.mislukt ?? []) letOp(mislukteFeedbackPunt(m));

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
  // "Jouw lidnummer is <lidnummer>." in de footer: het template zet het relatienummer er al onder.
  const zonderNummer = velden.footer
    .split(/(?<=[.!?])\s+/)
    .filter((zin) => !NUMMER_PLEK.test(zin))
    .join(" ")
    .trim();
  if (zonderNummer !== velden.footer) letOp("Footer: de zin met het lidnummer is weggelaten; het template zet het relatienummer al onder de mail.");
  // Taal, stap 2: de footer is een zin en eindigt met een punt.
  const { regel: footer, wijziging: footerPunt } = metSlotteken(zonderNummer, ".");
  if (footerPunt) taal.push({ ...footerPunt, veld: "footer" });

  const copy = copyNaarBlokken(velden.copy, velden.ctaLinks);
  taal.push(...copy.verbeteringen.map((w) => ({ ...w, veld: "copy" as const })));

  // De voornaam in onderwerp of snippet zet PSV Tools niet om; de rest is nog in te vullen.
  const voorvertoning = [...new Set([...`${velden.onderwerp}\n${velden.snippet}`.matchAll(PLACEHOLDER)].map((m) => m[0]))];
  const voornaamBoven = voorvertoning.filter((p) => VOORNAAM_PLEK.test(p));
  if (voornaamBoven.length) {
    letOp(`De voornaam in het onderwerp of de snippet (${voornaamBoven.join(", ")}) zet PSV Tools niet om. Maak die in Maileon persoonlijk, of haal hem weg.`);
  }
  const placeholders = [
    ...new Set([...voorvertoning.filter((p) => !VOORNAAM_PLEK.test(p)), ...[...copy.tekst.matchAll(PLACEHOLDER)].map((m) => m[0])]),
  ];
  if (placeholders.length) nodig(`Nog in te vullen: ${placeholders.join(", ")}.`);

  // Een header als bijlage (header.jpg) haalt `zetBeelden` weg; deze melding gaat dan weg.
  if (velden.header) letOp(HEADER_LINK_PUNT);

  // Een knop zonder link komt er toch in (de link van het template, of "#"): de link kan later.
  for (const knop of copy.knoppenZonderLink) {
    letOp(`Knop "${knop}" heeft nog geen link. Zet de link achter de knop ("Button: ${knop}: https://…") of achter "Link / URL CTA".`);
  }
  for (const knop of copy.knoppenMetPlek) {
    letOp(`Knop "${knop.label}" had als link "${knop.plek}" en heeft de link uit "Link / URL CTA" gekregen (${knop.url}). Klopt dat niet, zet de juiste link achter de knop ("Button: ${knop.label}: https://…").`);
  }
  for (const knop of copy.knoppenOpVolgorde) {
    letOp(`Knop "${knop.label}" heeft link ${knop.n} uit "Links" gekregen (${knop.url}): de knoppen volgen de volgorde van de links. Klopt dat niet, zet de link dan onder de knop ("Link: …").`);
  }
  for (const veld of copy.onbekendeVelden) nodig(`Dynamisch veld "${veld}": de naam in Maileon is onbekend. Staat nu als [onbekend veld] in de mail.`);
  for (const veld of copy.teControlerenVelden) letOp(`Dynamisch veld "${veld}": controleer de naam in Maileon.`);
  // Pre-match en PSV Play hebben geen aanhef.
  const zonderAanhef = keuze && ["prematch", "prematchvrouwen", "psvplay"].includes(keuze.template);
  // Een fanmail (alles behalve Business) begint altijd met de voornaam, met "PSV-fan" als die er niet is.
  const fanmail = Boolean(keuze && !zonderAanhef && keuze.template !== "business" && velden.copy);
  const aanhef = fanmail ? fanAanhef(copy.aanhef) : copy.aanhef;
  if (fanmail && aanhef && aanhef !== copy.aanhef) {
    const nieuw = `"${aanhef.replace("{VOORNAAM}", "[voornaam]")}"`;
    punten.push({
      soort: "verbeterd",
      tekst: copy.aanhef
        ? `Aanhef met de voornaam uit Maileon, en "PSV-fan" als die er niet is: "${zonderHtml(copy.aanhef)}" werd ${nieuw}`
        : `Aanhef met de voornaam uit Maileon, en "PSV-fan" als die er niet is: ${nieuw} staat boven de mail`,
    });
  }
  if (velden.copy && !aanhef && !zonderAanhef) letOp("Geen aanhef in de copy; de standaardaanhef van het template staat erin.");
  if (velden.copy && !copy.blocks.some((b) => b.heeftCta)) letOp("Geen knop gevonden in de copy (een regel als \"Button: TEKST: link\").");
  if (lijktEngels(copy.tekst)) {
    letOp("De copy is Engels, maar de vaste teksten van het template (boven en onder de mail) zijn Nederlands. Controleer de mail in Maileon.");
  }

  punten.push(...taalPunten(taal));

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
      ...(aanhef && { aanhefText: aanhef }),
      heeftAfsluitRegel: Boolean(copy.afsluiting),
      afsluitRegel: copy.afsluiting ?? "",
      ...(footer && { disclaimerTekst: footer }),
      copyBlokken: copy.blocks,
      ...(keuze.naam && isVariant(keuze.naam) && { templateNaam: keuze.naam }),
    };
    opzet = bouwOpzet(keuze.template, basis, copy, velden.ctaLink, heroAlt, letOp, nodig);
  }

  return {
    velden,
    opzet,
    onderwerp: velden.onderwerp,
    punten,
    beeldenInBrief: fotosVoorBd(bron.tekst),
    ctaLink: velden.ctaLink,
    bron: bronVan(gelezen),
    feedbackMislukt: feedback?.mislukt ?? [],
  };
}
