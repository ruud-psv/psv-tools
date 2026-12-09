import type { BlokOpzet, MailOpzet } from "@/lib/asana/brief";
import { applyUtm, normalizeUrl } from "@/lib/mail-builder/html";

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

function metPaddingBoven(json: BlokJson, px: number): BlokJson {
  const s = json.style as { contentStyle?: { padding?: Record<string, number> } } | undefined;
  const p = s?.contentStyle?.padding;
  if (p && typeof p.paddingTop === "number" && p.paddingTop >= 0 && p.paddingTop < px) p.paddingTop = px;
  return json;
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

/** De aanhef in de tekst van het template: de tekst rond de voornaam vervangen, de opmaak eromheen blijft. */
function vulAanhef(tekst: string, aanhef: string): string {
  return tekst.replace(/>([^<]*\[\[% contact 'FIRSTNAME' '[^']*'\]\][^<]*)</, (_, oud: string) => {
    const reserve = oud.match(VOORNAAM_TOKEN)?.[1] ?? "PSV-supporter";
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

  const nieuw: string[] = [];
  let naTitel = false;
  inhoud.blokken.forEach((blok, i) => {
    const titel = (blok.titel ?? "").trim();
    const kleur = blok.blockBg === "grijs" ? grijs : wit;
    const knop = blok.heeftCta && blok.ctaLabel.trim() ? { label: blok.ctaLabel.trim(), url: blok.ctaUrl } : null;
    let content = blok.content.trim();

    if (titel && titelProto) {
      const json = metKleur(kopie(titelProto.json), kleur);
      json.content = { ...json.content, text: `<b>${escapeHtml(titel)}</b>` };
      nieuw.push(schrijfBlok(titelProto, json));
    } else if (titel) {
      content = content ? `<b>${escapeHtml(titel)}</b><br>${content}` : `<b>${escapeHtml(titel)}</b>`;
    }

    if (content) {
      const proto = titel && tekstGrijs ? tekstGrijs : naTitel && tekstNa ? tekstNa : tekstWit;
      const json = metKleur(kopie(proto.json), kleur);
      if (!titel && i > 0) metPaddingBoven(json, 20);
      json.content = { ...json.content, text: tekstHtml(content, inhoud.utmCampaign) };
      nieuw.push(schrijfBlok(proto, json));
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
        nieuw.push(schrijfBlok(proto, json));
      }
    }
    if (titel) naTitel = true;
  });

  if (inhoud.afsluiting) {
    const proto = afsluitProto ?? tekstNa ?? tekstWit;
    const json = metKleur(kopie(proto.json), wit);
    if (!afsluitProto) metPaddingBoven(json, 20);
    json.content = { ...json.content, text: tekstHtml(inhoud.afsluiting, inhoud.utmCampaign) };
    nieuw.push(schrijfBlok(proto, json));
  }

  // Vervangingen van achter naar voor, zodat de posities kloppen.
  const vervangingen: { start: number; eind: number; tekst: string }[] = [];
  if (inhoudBlokken.length > 0) {
    vervangingen.push({ start: inhoudBlokken[0].start, eind: inhoudBlokken[inhoudBlokken.length - 1].eind, tekst: nieuw.join("\n") });
  } else {
    vervangingen.push({ start: blokken[a].eind, eind: blokken[a].eind, tekst: nieuw.join("\n") });
  }

  if (inhoud.aanhef) {
    const json = kopie(blokken[a].json);
    json.content = { ...json.content, text: vulAanhef(tekstVan(blokken[a]), inhoud.aanhef) };
    vervangingen.push({ start: blokken[a].start, eind: blokken[a].eind, tekst: schrijfBlok(blokken[a], json) });
  }

  const header = blokken.slice(0, a).filter((b) => b.soort === "image").pop();
  if (inhoud.header && header) {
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

  if (inhoud.footer) {
    const footer = blokken.find((b) => b.soort === "text" && /Je ontvangt deze e-?mail omdat/i.test(tekstVan(b)));
    if (footer) {
      const json = kopie(footer.json);
      json.content = { ...json.content, text: vulFooter(tekstVan(footer), inhoud.footer) };
      vervangingen.push({ start: footer.start, eind: footer.eind, tekst: schrijfBlok(footer, json) });
    } else {
      letOp.push("Het template heeft geen regel \"Je ontvangt deze e-mail omdat…\"; de footer uit de brief staat er niet in.");
    }
  }

  let uit = html;
  for (const v of vervangingen.sort((x, y) => y.start - x.start)) uit = uit.slice(0, v.start) + v.tekst + uit.slice(v.eind);
  return { html: uit, letOp };
}

/* ---------- Voor de tests en de controle ---------- */

/** De blokken van een (gevuld) template: soort en inhoud, om te controleren wat erin staat. */
export function blokkenVan(html: string): { soort: string; content: Record<string, unknown>; kleur?: string }[] {
  return leesBlokken(html).map((b) => ({ soort: b.soort, content: b.json.content ?? {}, ...(kleurVan(b) && { kleur: kleurVan(b) }) }));
}
