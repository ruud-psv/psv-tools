import type { BlokOpzet, MailOpzet, PrematchBlokOpzet } from "@/lib/asana/brief";
import { applyUtm, makeInitialState, normalizeUrl } from "@/lib/mail-builder/html";

/**
 * Een template uit Maileon (nieuwe editor) vullen met de inhoud van een
 * content brief. Het template is het beginpunt: opmaak, header, footer,
 * socials en afmeldlinks blijven zoals in Maileon; PSV Tools vult alleen de
 * blokken in die bij de mail horen.
 *
 * Een template van de nieuwe editor is HTML met Maileon-markup. Elk blok is
 * een `<div maileon:block maileon:native="text|image|button|…">` met daarin
 * JSON in base64: `{ style, content }`. Een tekstblok heeft `content.text`
 * (HTML), een afbeelding `content.url`, `alt` en `link`, een knop
 * `content.label` (en `link`). Links staan als Maileon-token:
 * `[[LINK|"https://…"]]`, en in de HTML van een tekst met `&quot;`.
 *
 * Zo herkent PSV Tools de delen van het template (werkt voor elk template in
 * dezelfde opzet als Kaartverkoop, FANstore en Soccer School):
 *
 * - **Aanhef**: het tekstblok met `contact 'FIRSTNAME'`.
 * - **Header**: de laatste afbeelding vóór de aanhef.
 * - **Inhoud**: de blokken (tekst en knoppen) direct na de aanhef, tot het
 *   eerste ander soort blok. Daarin de voorbeelden die PSV Tools kopieert:
 *   een titel (korte vette tekst), de tekst eronder, een knop, de tekst
 *   ervoor en erna, en de afsluiting ("Afsluiting.").
 * - **Footer**: het tekstblok met "Je ontvangt deze e-mail omdat".
 *
 * Voor elk blok uit de brief komt er een kopie van die voorbeelden: titel,
 * tekst en knop, op wit of grijs zoals in de brief. De voorbeeldtekst
 * (Lorem ipsum) verdwijnt.
 */

/* ---------- Wat er in het template komt ---------- */

export interface TemplateInhoud {
  /** "Hoi {VOORNAAM}"; zonder: de aanhef van het template. */
  aanhef?: string;
  /** De header uit de bijlagen; wat ontbreekt, blijft van het template. */
  header?: { url?: string; alt?: string; link?: string };
  blokken: BlokOpzet[];
  afsluiting?: string;
  /** De regel "Je ontvangt deze e-mail omdat…". */
  footer?: string;
  utmCampaign: string;
  /**
   * Pre-match (PSV 1 en Vrouwen): blokken met beeld, titel, tekst en knop, en
   * de knop onder de header (`null`: geen link in de brief). Dan gelden
   * `blokken`, `aanhef` en `afsluiting` niet.
   */
  prematch?: { blokken: PrematchBlokOpzet[]; knop: { label: string; url: string } | null };
}

/** De inhoud uit de opzet van de brief, met titels apart (`copyBlokken`). */
export function inhoudUitOpzet(opzet: MailOpzet): TemplateInhoud {
  const header = {
    ...(opzet.heroPreviewUrl && { url: opzet.heroPreviewUrl }),
    ...(opzet.heroAlt && { alt: opzet.heroAlt }),
    ...(opzet.heroLink && { link: opzet.heroLink }),
  };
  return {
    ...(opzet.aanhefText && { aanhef: opzet.aanhefText }),
    ...(Object.keys(header).length > 0 && { header }),
    blokken: opzet.copyBlokken ?? opzet.blocks,
    ...(opzet.heeftAfsluitRegel && opzet.afsluitRegel && { afsluiting: opzet.afsluitRegel }),
    ...(opzet.disclaimerTekst && { footer: opzet.disclaimerTekst }),
    utmCampaign: opzet.utmCampaign,
    ...(opzet.prematchBlocks && {
      prematch: {
        blokken: opzet.prematchBlocks,
        knop:
          opzet.prematchHeeftCta && opzet.prematchCtaUrl
            ? { label: makeInitialState("prematch").prematchCtaLabel, url: opzet.prematchCtaUrl }
            : null,
      },
    }),
  };
}

/* ---------- Blokken lezen en schrijven ---------- */

interface BlokJson {
  style?: Record<string, unknown>;
  content?: Record<string, unknown>;
  [sleutel: string]: unknown;
}

interface Blok {
  start: number;
  eind: number;
  soort: string;
  /** De attributen na `maileon:native`, zoals zichtbaarheidsregels. */
  rest: string;
  json: BlokJson;
}

const BLOK = /<div id="([^"]*)" maileon:block="" maileon:native="([a-z-]+)"([^>]*)>([A-Za-z0-9+/=\s]*)<\/div>/g;

function leesBlokken(html: string): Blok[] {
  const blokken: Blok[] = [];
  for (const m of html.matchAll(BLOK)) {
    let json: BlokJson;
    try {
      json = JSON.parse(Buffer.from(m[4].replace(/\s/g, ""), "base64").toString("utf8")) as BlokJson;
    } catch {
      continue;
    }
    blokken.push({ start: m.index, eind: m.index + m[0].length, soort: m[2], rest: m[3], json });
  }
  return blokken;
}

function schrijfBlok(blok: Pick<Blok, "soort" | "rest">, json: BlokJson): string {
  const id = `m${globalThis.crypto.randomUUID()}`;
  const data = Buffer.from(JSON.stringify(json), "utf8").toString("base64");
  return `<div id="${id}" maileon:block="" maileon:native="${blok.soort}"${blok.rest}>${data}</div>`;
}

function kopie(json: BlokJson): BlokJson {
  return JSON.parse(JSON.stringify(json)) as BlokJson;
}

function tekstVan(blok: Blok): string {
  const t = blok.json.content?.text;
  return typeof t === "string" ? t : "";
}

/** De zichtbare tekst: zonder tags en witruimte. */
function zichtbaar(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

const VET = /^\s*(?:<p[^>]*>)?\s*<(b|strong)>([\s\S]*?)<\/\1>\s*(?:<br\s*\/?>)?\s*(?:<\/p>)?\s*$/i;

function isTitel(blok: Blok): boolean {
  const m = blok.soort === "text" && tekstVan(blok).match(VET);
  return !!m && zichtbaar(m[2]).length > 0 && zichtbaar(m[2]).length <= 40;
}

function isAfsluiting(blok: Blok): boolean {
  return blok.soort === "text" && /^afsluiting\.?$/i.test(zichtbaar(tekstVan(blok)));
}

/** De achtergrondkleur van een blok (tekst: `contentStyle`, knop: `containerStyle`). */
function kleurVan(blok: Blok | undefined): string | undefined {
  const s = blok?.json.style as { contentStyle?: { background?: { backgroundColor?: unknown } }; containerStyle?: { background?: { backgroundColor?: unknown } } } | undefined;
  const k = s?.contentStyle?.background?.backgroundColor ?? s?.containerStyle?.background?.backgroundColor;
  return typeof k === "string" ? k : undefined;
}

/** Zet de achtergrond van een kopie op `kleur`, waar het blok er een heeft. */
function metKleur(json: BlokJson, kleur: string | undefined): BlokJson {
  if (!kleur) return json;
  const s = (json.style ?? {}) as Record<string, { background?: { backgroundColor?: unknown } } | undefined>;
  for (const sleutel of ["contentStyle", "containerStyle"]) {
    const deel = s[sleutel];
    if (deel?.background && typeof deel.background === "object") deel.background.backgroundColor = kleur;
  }
  return json;
}

/* ---------- Witruimte ---------- */

/**
 * De witruimte in de inhoud komt niet van de voorbeeldblokken (die hebben
 * elk hun eigen marges, bedoeld voor hun plek in het template), maar van één
 * ritme, in pixels:
 */
export const RUIMTE = {
  /** Tussen twee delen op dezelfde achtergrond: tekst, knop, afsluiting. */
  tussen: 20,
  /** Tussen een titel en de tekst eronder. */
  onderTitel: 10,
  /** Boven een titel (een nieuw blok) op dezelfde achtergrond. */
  bovenTitel: 30,
  /** Binnen een vlak bij een wissel van achtergrond (wit naar grijs en terug). */
  vlak: 20,
  /** Onder het laatste deel, vóór de footer. */
  einde: 30,
} as const;

type Padding = Record<string, unknown>;

function paddingVan(json: BlokJson, soort: string): Padding | undefined {
  const s = json.style as { padding?: unknown; contentStyle?: { padding?: unknown } } | undefined;
  const p = soort === "button" ? s?.padding : s?.contentStyle?.padding;
  return p && typeof p === "object" ? (p as Padding) : undefined;
}

/** Zet de marges boven en onder (en eventueel links en rechts) van een tekst- of knopblok. */
function zetPadding(json: BlokJson, soort: string, boven: number, onder: number, zijkant?: { links: number; rechts: number }): void {
  const style = (json.style ??= {}) as Record<string, unknown>;
  const nieuw: Padding = {
    ...(paddingVan(json, soort) ?? {}),
    padding: -1,
    paddingTop: boven,
    paddingBottom: onder,
    ...(zijkant && { paddingLeft: zijkant.links, paddingRight: zijkant.rechts }),
  };
  if (soort === "button") {
    style.padding = nieuw;
  } else {
    const content = (style.contentStyle && typeof style.contentStyle === "object" ? style.contentStyle : {}) as Record<string, unknown>;
    style.contentStyle = { ...content, padding: nieuw };
  }
}

/** Links en rechts van een tekstblok, zodat knoppen gelijk staan met de tekst. */
function zijkantVan(blok: Blok): { links: number; rechts: number } | undefined {
  const p = paddingVan(blok.json, blok.soort);
  const links = p?.paddingLeft;
  const rechts = p?.paddingRight;
  return typeof links === "number" && links >= 0 && typeof rechts === "number" && rechts >= 0 ? { links, rechts } : undefined;
}

type Rol = "titel" | "tekst" | "knop" | "afsluiting";

interface Deel {
  proto: Blok;
  json: BlokJson;
  rol: Rol;
  kleur: string | undefined;
}

/** Marges boven en onder per deel, volgens `RUIMTE`. De aanhef erboven heeft `RUIMTE.tussen` onder zich. */
function metRitme(delen: Deel[], wit: string | undefined, zijkant: { links: number; rechts: number } | undefined): void {
  delen.forEach((deel, k) => {
    const vorige = delen[k - 1];
    const volgende = delen[k + 1];
    let boven: number;
    if (!vorige) boven = deel.kleur === wit ? 0 : RUIMTE.vlak;
    else if (vorige.kleur !== deel.kleur) boven = RUIMTE.vlak;
    else if (deel.rol === "titel") boven = RUIMTE.bovenTitel;
    else if (vorige.rol === "titel" && deel.rol === "tekst") boven = RUIMTE.onderTitel;
    else boven = RUIMTE.tussen;
    const onder = !volgende ? RUIMTE.einde : volgende.kleur !== deel.kleur ? RUIMTE.vlak : 0;
    zetPadding(deel.json, deel.proto.soort, boven, onder, deel.rol === "knop" ? zijkant : undefined);
  });
}

/* ---------- Tekst en links ---------- */

function escapeHtml(tekst: string): string {
  return tekst.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Een link met UTM, zoals de Mail Builder hem maakt. Leeg als er geen link is. */
function metUtm(url: string, utmCampaign: string): string {
  const u = normalizeUrl(url.replace(/&amp;/g, "&").trim());
  return u ? applyUtm(u, utmCampaign) : "";
}

/** Een link voor in JSON (`link` van een afbeelding of knop). */
function linkToken(url: string, utmCampaign: string): string | null {
  if (/^\[\[/.test(url.trim())) return url.trim();
  const u = metUtm(url, utmCampaign);
  return u ? `[[LINK|"${u}"]]` : null;
}

/**
 * HTML uit de brief als tekst van een blok: alinea's als `<br>`, en links met
 * Maileon-tracking en UTM. Opmaak (vet, cursief, opsommingen) blijft.
 */
export function tekstHtml(html: string, utmCampaign: string): string {
  const schoon = html
    .replace(/<\/?(div|p)[^>]*>/gi, (tag) => (tag.startsWith("</") ? "<br>" : ""))
    .replace(/(<br\s*\/?>\s*)+$/i, "")
    .replace(/^(\s*<br\s*\/?>\s*)+/i, "")
    .trim();
  return schoon.replace(/<a\s[^>]*?href="([^"]*)"[^>]*>/gi, (tag, href: string) => {
    const echt = href.replace(/&amp;/g, "&").trim();
    if (/^(\[\[|mailto:|tel:|#)/i.test(echt)) return tag;
    const u = metUtm(echt, utmCampaign);
    if (!u) return tag;
    return `<a href="[[LINK|&quot;${escapeHtml(u)}&quot;]]" rel="noopener noreferrer" target="_blank">`;
  });
}

const VOORNAAM_TOKEN = /\[\[% contact 'FIRSTNAME' '([^']*)'\]\]/;

/** Wie geen voornaam in Maileon heeft, krijgt deze naam in de aanhef. */
export const VOORNAAM_RESERVE = "PSV-fan";

/** De reserve in de voornaam van het template, ook als de brief geen eigen aanhef heeft. */
function metReserve(tekst: string): string {
  return tekst.replace(/\[\[% contact '(FIRSTNAME|FULLNAME)' '[^']*'\]\]/g, `[[% contact '$1' '${VOORNAAM_RESERVE}']]`);
}

/** De aanhef in de tekst van het template: de tekst rond de voornaam vervangen, de opmaak eromheen blijft. */
function vulAanhef(tekst: string, aanhef: string): string {
  return tekst.replace(/>([^<]*\[\[% contact 'FIRSTNAME' '[^']*'\]\][^<]*)</, (_, oud: string) => {
    const reserve = VOORNAAM_RESERVE;
    const kaal = aanhef.trim().replace(/[,!]+$/, "");
    const nieuw = escapeHtml(kaal)
      .replace(/\{VOORNAAM\}/g, `[[% contact 'FIRSTNAME' '${reserve}']]`)
      .replace(/\{VOLLEDIGE NAAM\}/g, `[[% contact 'FULLNAME' '${reserve}']]`);
    const slot = oud.trim().match(/[,!]$/)?.[0] ?? "";
    return `>${nieuw}${slot}<`;
  });
}

/** De footer: de zin "Je ontvangt deze e-mail omdat…" (of, als de brief ook de afmeldzin heeft, de hele alinea). */
function vulFooter(tekst: string, footer: string): string {
  const nieuw = escapeHtml(footer.trim());
  const alinea = /Je ontvangt deze e-?mail omdat[\s\S]*?(?=<br|$)/i;
  const zin = /Je ontvangt deze e-?mail omdat[\s\S]*?\.(?=\s|&nbsp;|<|$)/i;
  return /afmeld/i.test(footer) ? tekst.replace(alinea, nieuw) : tekst.replace(zin, nieuw);
}

/* ---------- Vullen ---------- */

export class TemplateVorm extends Error {}

export interface GevuldTemplate {
  html: string;
  /** Wat de brief vroeg maar het template niet kon: "let op" voor de aanvrager. */
  letOp: string[];
}

/**
 * Vult de HTML van een template (met Maileon-markup) met de inhoud. Gooit
 * `TemplateVorm` als het template niet de opzet heeft die PSV Tools kent.
 */
export function vulTemplate(html: string, inhoud: TemplateInhoud): GevuldTemplate {
  return inhoud.prematch ? vulPrematch(html, inhoud, inhoud.prematch) : vulGewoon(html, inhoud);
}

interface Vervanging {
  start: number;
  eind: number;
  tekst: string;
}

/** De header (beeld, alt-tekst, link) uit de brief; wat ontbreekt, blijft van het template. */
function vervangHeader(header: Blok | undefined, inhoud: TemplateInhoud, vervangingen: Vervanging[]): void {
  if (!inhoud.header || !header) return;
  const json = kopie(header.json);
  const link = inhoud.header.link ? linkToken(inhoud.header.link, inhoud.utmCampaign) : null;
  json.content = {
    ...json.content,
    ...(inhoud.header.url && { url: inhoud.header.url }),
    ...(inhoud.header.alt && { alt: inhoud.header.alt }),
    ...(link && { link }),
  };
  vervangingen.push({ start: header.start, eind: header.eind, tekst: schrijfBlok(header, json) });
}

/** De zin "Je ontvangt deze e-mail omdat…" uit de brief. */
function vervangFooter(blokken: Blok[], inhoud: TemplateInhoud, vervangingen: Vervanging[], letOp: string[]): void {
  if (!inhoud.footer) return;
  const footer = blokken.find((b) => b.soort === "text" && /Je ontvangt deze e-?mail omdat/i.test(tekstVan(b)));
  if (!footer) {
    letOp.push("Het template heeft geen regel \"Je ontvangt deze e-mail omdat…\"; de footer uit de brief staat er niet in.");
    return;
  }
  const json = kopie(footer.json);
  json.content = { ...json.content, text: vulFooter(tekstVan(footer), inhoud.footer) };
  vervangingen.push({ start: footer.start, eind: footer.eind, tekst: schrijfBlok(footer, json) });
}

function pasToe(html: string, vervangingen: Vervanging[]): string {
  // Van achter naar voor, zodat de posities kloppen.
  let uit = html;
  for (const v of [...vervangingen].sort((x, y) => y.start - x.start)) uit = uit.slice(0, v.start) + v.tekst + uit.slice(v.eind);
  return uit;
}

/** Templates met een aanhef en daaronder tekst en knoppen (Kaartverkoop, FANstore, Soccer School, …). */
function vulGewoon(html: string, inhoud: TemplateInhoud): GevuldTemplate {
  const blokken = leesBlokken(html);
  const letOp: string[] = [];

  const a = blokken.findIndex((b) => b.soort === "text" && VOORNAAM_TOKEN.test(tekstVan(b)));
  if (a < 0) throw new TemplateVorm("Dit template heeft geen aanhef met de voornaam, dus PSV Tools weet niet waar de tekst moet komen.");

  // De inhoud: tekst en knoppen direct na de aanhef, zonder iets ertussen.
  let z = a + 1;
  while (
    z < blokken.length &&
    (blokken[z].soort === "text" || blokken[z].soort === "button") &&
    html.slice(blokken[z - 1].eind, blokken[z].start).trim() === ""
  ) {
    z++;
  }
  const inhoudBlokken = blokken.slice(a + 1, z);

  const afsluitProto = inhoudBlokken.find(isAfsluiting);
  const eigen = inhoudBlokken.filter((b) => b !== afsluitProto);
  const t = eigen.findIndex(isTitel);
  const titelProto = t >= 0 ? eigen[t] : undefined;
  const voor = t >= 0 ? eigen.slice(0, t) : eigen;
  const na = t >= 0 ? eigen.slice(t + 1) : [];
  const tekstWit = voor.find((b) => b.soort === "text") ?? eigen.find((b) => b.soort === "text" && !isTitel(b));
  const knopWit = voor.find((b) => b.soort === "button") ?? eigen.find((b) => b.soort === "button");
  const tekstGrijs = na[0]?.soort === "text" ? na[0] : undefined;
  const knopGrijs = na.find((b, i) => b.soort === "button" && i <= 1);
  // De tekst na het grijze blok, op wit: de laatste tekst vóór de afsluiting.
  const tekstNa = [...na].reverse().find((b) => b.soort === "text" && b !== tekstGrijs && kleurVan(b) === kleurVan(tekstWit));
  if (!tekstWit) throw new TemplateVorm("Dit template heeft geen tekstblok na de aanhef, dus PSV Tools weet niet waar de tekst moet komen.");

  const wit = kleurVan(tekstWit);
  const grijs = kleurVan(tekstGrijs) ?? kleurVan(titelProto) ?? "#F1F1F1";

  const delen: Deel[] = [];
  let naTitel = false;
  inhoud.blokken.forEach((blok, i) => {
    const titel = (blok.titel ?? "").trim();
    const kleur = blok.blockBg === "grijs" ? grijs : wit;
    const knop = blok.heeftCta && blok.ctaLabel.trim() ? { label: blok.ctaLabel.trim(), url: blok.ctaUrl } : null;
    let content = blok.content.trim();

    if (titel && titelProto) {
      const json = metKleur(kopie(titelProto.json), kleur);
      json.content = { ...json.content, text: `<b>${escapeHtml(titel)}</b>` };
      delen.push({ proto: titelProto, json, rol: "titel", kleur });
    } else if (titel) {
      content = content ? `<b>${escapeHtml(titel)}</b><br>${content}` : `<b>${escapeHtml(titel)}</b>`;
    }

    if (content) {
      const proto = titel && tekstGrijs ? tekstGrijs : naTitel && tekstNa ? tekstNa : tekstWit;
      const json = metKleur(kopie(proto.json), kleur);
      json.content = { ...json.content, text: tekstHtml(content, inhoud.utmCampaign) };
      delen.push({ proto, json, rol: "tekst", kleur });
    }

    if (knop) {
      const proto = titel && knopGrijs ? knopGrijs : knopWit;
      if (!proto) {
        letOp.push(`Het template heeft geen knop; de knop "${knop.label}" staat er niet in. Voeg hem toe in Maileon.`);
      } else {
        const json = metKleur(kopie(proto.json), kleur);
        const link = linkToken(knop.url, inhoud.utmCampaign);
        json.content = { ...json.content, label: knop.label, ...(link && { link }) };
        if (!link) letOp.push(`De knop "${knop.label}" heeft geen link.`);
        delen.push({ proto, json, rol: "knop", kleur });
      }
    }
    if (titel) naTitel = true;
  });

  if (inhoud.afsluiting) {
    const proto = afsluitProto ?? tekstNa ?? tekstWit;
    const json = metKleur(kopie(proto.json), wit);
    json.content = { ...json.content, text: tekstHtml(inhoud.afsluiting, inhoud.utmCampaign) };
    delen.push({ proto, json, rol: "afsluiting", kleur: wit });
  }

  metRitme(delen, wit, zijkantVan(tekstWit));
  const nieuw = delen.map((d) => schrijfBlok(d.proto, d.json));

  const vervangingen: Vervanging[] = [];
  if (inhoudBlokken.length > 0) {
    vervangingen.push({ start: inhoudBlokken[0].start, eind: inhoudBlokken[inhoudBlokken.length - 1].eind, tekst: nieuw.join("\n") });
  } else {
    vervangingen.push({ start: blokken[a].eind, eind: blokken[a].eind, tekst: nieuw.join("\n") });
  }

  // De aanhef: de tekst uit de brief, en onder de aanhef dezelfde ruimte als tussen de rest.
  const aanhefPadding = paddingVan(blokken[a].json, "text");
  const aanhefOnder = aanhefPadding?.paddingBottom;
  const aanhefTekst = tekstVan(blokken[a]);
  const nieuweAanhef = inhoud.aanhef ? vulAanhef(aanhefTekst, inhoud.aanhef) : metReserve(aanhefTekst);
  if (nieuweAanhef !== aanhefTekst || aanhefOnder !== RUIMTE.tussen) {
    const json = kopie(blokken[a].json);
    if (nieuweAanhef !== aanhefTekst) json.content = { ...json.content, text: nieuweAanhef };
    const boven = typeof aanhefPadding?.paddingTop === "number" && aanhefPadding.paddingTop >= 0 ? aanhefPadding.paddingTop : RUIMTE.einde;
    zetPadding(json, "text", boven, RUIMTE.tussen);
    vervangingen.push({ start: blokken[a].start, eind: blokken[a].eind, tekst: schrijfBlok(blokken[a], json) });
  }

  vervangHeader(blokken.slice(0, a).filter((b) => b.soort === "image").pop(), inhoud, vervangingen);
  vervangFooter(blokken, inhoud, vervangingen, letOp);
  return { html: pasToe(html, vervangingen), letOp };
}

/* ---------- Pre-match ---------- */

interface PrematchProto {
  beeld: Blok;
  titel: Blok;
  tekst?: Blok;
  knop?: Blok;
  kleur: string | undefined;
}

/**
 * Pre-match (PSV 1 en Vrouwen): geen aanhef, maar onder de header (en bij
 * PSV 1 een zwarte knop) blokken van beeld, titel, tekst en knop, wit of
 * grijs, met losse beelden ertussen (zoals "Live op ESPN"). Het laatste beeld
 * vóór de feedback en socials is de footer en blijft.
 *
 * Elk blok uit de brief wordt een kopie van het voorbeeldblok in die kleur,
 * met het beeld uit de bijlagen (`blok-1.jpg`, …). De voorbeeldblokken en de
 * losse beelden verdwijnen, net als in de Mail Builder: die horen niet in de
 * mail. De marges komen van het voorbeeldblok zelf: dat staat steeds op zijn
 * eigen plek.
 */
function vulPrematch(html: string, inhoud: TemplateInhoud, prematch: NonNullable<TemplateInhoud["prematch"]>): GevuldTemplate {
  const blokken = leesBlokken(html);
  const letOp: string[] = [];

  const begin = blokken.findIndex((b, i) => b.soort === "image" && !!blokken[i + 1] && isTitel(blokken[i + 1]));
  if (begin < 0) throw new TemplateVorm("Dit template heeft geen blok met beeld en titel, dus PSV Tools weet niet waar de blokken moeten komen.");
  // Het einde: het laatste beeld vóór de scheidingslijn (of de socials) is de footer.
  const scheiding = blokken.findIndex((b, i) => i > begin && (b.soort === "divider" || b.soort === "social-links"));
  const tot = scheiding < 0 ? blokken.length : scheiding;
  let footerBeeld = tot - 1;
  while (footerBeeld > begin && blokken[footerBeeld].soort !== "image") footerBeeld--;
  const gebied = blokken.slice(begin, footerBeeld > begin ? footerBeeld : tot);

  // De voorbeeldblokken: beeld, titel, en eventueel tekst en knop.
  const protos: PrematchProto[] = [];
  for (let i = 0; i < gebied.length; i++) {
    const b = gebied[i];
    if (b.soort !== "image") continue;
    if (!gebied[i + 1] || !isTitel(gebied[i + 1])) continue; // los beeld: hoort niet in de mail
    const titel = gebied[i + 1];
    const tekst = gebied[i + 2]?.soort === "text" && !isTitel(gebied[i + 2]) ? gebied[i + 2] : undefined;
    const knopPlek = i + (tekst ? 3 : 2);
    const knop = gebied[knopPlek]?.soort === "button" ? gebied[knopPlek] : undefined;
    protos.push({ beeld: b, titel, tekst, knop, kleur: kleurVan(titel) });
  }
  const wit = protos[0];
  const grijs = protos.find((p) => p.kleur && p.kleur !== wit.kleur);
  const tekstProto = protos.find((p) => p.tekst)?.tekst;
  const knopProto = protos.find((p) => p.knop)?.knop;

  const nieuw: string[] = [];
  prematch.blokken.forEach((blok, i) => {
    const proto = blok.bg === "lichtgrijs" && grijs ? grijs : wit;

    const beeld = kopie(proto.beeld.json);
    const beeldLink = blok.imageLink ? linkToken(blok.imageLink, inhoud.utmCampaign) : null;
    beeld.content = {
      ...beeld.content,
      ...(blok.imageUrl && { url: blok.imageUrl }),
      alt: blok.imageAlt || blok.titel,
      ...(beeldLink && { link: beeldLink }),
    };
    nieuw.push(schrijfBlok(proto.beeld, beeld));

    const titel = metKleur(kopie(proto.titel.json), proto.kleur);
    titel.content = { ...titel.content, text: `<b>${escapeHtml(blok.titel.trim())}</b>` };
    const delen: { blok: Blok; json: BlokJson }[] = [{ blok: proto.titel, json: titel }];

    const tekstBron = proto.tekst ?? tekstProto;
    if (blok.tekst.trim() && tekstBron) {
      const json = metKleur(kopie(tekstBron.json), proto.kleur);
      json.content = { ...json.content, text: tekstHtml(blok.tekst, inhoud.utmCampaign) };
      delen.push({ blok: tekstBron, json });
    }

    const knopBron = proto.knop ?? knopProto;
    const label = blok.ctaLabel.trim();
    if (blok.heeftCta && label) {
      if (!knopBron) {
        letOp.push(`Het template heeft geen knop; de knop "${label}" in blok ${i + 1} staat er niet in. Voeg hem toe in Maileon.`);
      } else {
        const json = metKleur(kopie(knopBron.json), proto.kleur);
        const link = linkToken(blok.ctaUrl, inhoud.utmCampaign);
        json.content = { ...json.content, label, ...(link && { link }) };
        if (!link) letOp.push(`De knop "${label}" in blok ${i + 1} heeft geen link.`);
        delen.push({ blok: knopBron, json });
      }
    }

    // Zonder knop krijgt het laatste deel de ruimte die de knop eronder had.
    const laatste = delen[delen.length - 1];
    if (laatste.blok.soort !== "button" && knopBron) {
      const onder = paddingVan(knopBron.json, "button")?.paddingBottom;
      const p = paddingVan(laatste.json, "text");
      if (typeof onder === "number" && onder >= 0) zetPadding(laatste.json, "text", typeof p?.paddingTop === "number" ? p.paddingTop : 0, onder);
    }
    for (const d of delen) nieuw.push(schrijfBlok(d.blok, d.json));
  });

  const vervangingen: Vervanging[] = [{ start: gebied[0].start, eind: gebied[gebied.length - 1].eind, tekst: nieuw.join("\n") }];

  // De zwarte knop onder de header (PSV 1): label en link uit de brief.
  const headerKnop = blokken.slice(0, begin).find((b) => b.soort === "button");
  if (headerKnop) {
    const json = kopie(headerKnop.json);
    if (prematch.knop) {
      const link = linkToken(prematch.knop.url, inhoud.utmCampaign);
      json.content = { ...json.content, label: prematch.knop.label, ...(link && { link }) };
    } else {
      json.content = { ...json.content, label: makeInitialState("prematch").prematchCtaLabel };
      letOp.push("De brief heeft geen link voor de knop onder de header; die gaat nog naar de link van het template.");
    }
    vervangingen.push({ start: headerKnop.start, eind: headerKnop.eind, tekst: schrijfBlok(headerKnop, json) });
  }

  vervangHeader(blokken.slice(0, begin).find((b) => b.soort === "image"), inhoud, vervangingen);
  vervangFooter(blokken, inhoud, vervangingen, letOp);
  return { html: pasToe(html, vervangingen), letOp };
}

/* ---------- Voor de tests en de controle ---------- */

/** De blokken van een (gevuld) template: soort en inhoud, om te controleren wat erin staat. */
export function blokkenVan(
  html: string
): { soort: string; content: Record<string, unknown>; kleur?: string; boven?: number; onder?: number; links?: number }[] {
  return leesBlokken(html).map((b) => {
    const p = paddingVan(b.json, b.soort);
    const getal = (w: unknown) => (typeof w === "number" && w >= 0 ? w : undefined);
    const ruimte = { boven: getal(p?.paddingTop), onder: getal(p?.paddingBottom), links: getal(p?.paddingLeft) };
    return {
      soort: b.soort,
      content: b.json.content ?? {},
      ...(kleurVan(b) && { kleur: kleurVan(b) }),
      ...Object.fromEntries(Object.entries(ruimte).filter(([, w]) => w !== undefined)),
    };
  });
}
