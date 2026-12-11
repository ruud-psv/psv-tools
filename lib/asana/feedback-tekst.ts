import { LINK_AAN, LINK_TEKST, LINK_UIT, SCHUIN_AAN, SCHUIN_UIT, VET_AAN, VET_UIT } from "./rijke-tekst";

/**
 * Feedback op een mail-concept als wijzigingen in de tekst van de brief.
 *
 * Een wijziging is zoek-en-vervang in één veld van de brief, op de tekst
 * zoals de aanvrager hem schreef (vóór de taalregels van PSV Tools). Zo
 * loopt de aangepaste tekst door dezelfde controles en taalregels als de
 * rest, en kan de automaat de wijzigingen opnieuw toepassen als de brief
 * later verandert. Wat niet meer past, meldt hij.
 *
 * Opmaak in de copy staat in de brief als tekens uit het privégebied van
 * Unicode (`rijke-tekst.ts`). Voor Claude en in de opslag is dat gewone
 * HTML: `<b>`, `<i>` en `<a href="…">`. Dit bestand heeft geen andere
 * afhankelijkheden, zodat de brief-lezer het kan gebruiken.
 */

export const FEEDBACK_VELDEN = ["onderwerp", "snippet", "copy", "footer", "links"] as const;
export type FeedbackVeld = (typeof FEEDBACK_VELDEN)[number];

/** Hoe een veld in een reactie heet. */
export const VELD_NAAM: Record<FeedbackVeld, string> = {
  onderwerp: "Onderwerp",
  snippet: "Snippet",
  copy: "Copy",
  footer: "Footer",
  links: "Links",
};

export interface Aanpassing {
  veld: FeedbackVeld;
  /** Letterlijke tekst die precies één keer in het veld staat; leeg alleen als het veld leeg is. */
  zoek: string;
  vervang: string;
  /** Wat er veranderd is, in een korte zin, voor de reactie in Asana. */
  uitleg?: string;
}

/**
 * De tekst van de brief die feedback mag aanpassen, met opmaak als tekens
 * (zoals de brief-lezer hem heeft; `naarLeesbaar` maakt er HTML van).
 * `links`: de links achter "Link / URL CTA", één per regel.
 */
export type BronTekst = Record<FeedbackVeld, string>;

export function isFeedbackVeld(waarde: unknown): waarde is FeedbackVeld {
  return typeof waarde === "string" && (FEEDBACK_VELDEN as readonly string[]).includes(waarde);
}

const LINK_BEGIN = new RegExp(`${LINK_AAN}([^${LINK_TEKST}${LINK_UIT}]*)${LINK_TEKST}`, "g");

function attribuut(waarde: string): string {
  return waarde.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** Opmaak-tekens naar HTML: wat Claude leest en wat de opslag bewaart. */
export function naarLeesbaar(tekst: string): string {
  return tekst
    .replace(LINK_BEGIN, (_, url: string) => `<a href="${attribuut(url)}">`)
    .split(LINK_UIT)
    .join("</a>")
    .split(VET_AAN)
    .join("<b>")
    .split(VET_UIT)
    .join("</b>")
    .split(SCHUIN_AAN)
    .join("<i>")
    .split(SCHUIN_UIT)
    .join("</i>");
}

/** HTML terug naar opmaak-tekens. Ook `<strong>` en `<em>` tellen als vet en cursief. */
export function metOpmaak(tekst: string): string {
  return tekst
    .replace(/<a\s+href\s*=\s*(["'])(.*?)\1\s*>/gi, (_, __, url: string) => `${LINK_AAN}${url.replace(/&quot;/g, '"').replace(/&amp;/g, "&")}${LINK_TEKST}`)
    .replace(/<\/a\s*>/gi, LINK_UIT)
    .replace(/<(?:b|strong)\s*>/gi, VET_AAN)
    .replace(/<\/(?:b|strong)\s*>/gi, VET_UIT)
    .replace(/<(?:i|em)\s*>/gi, SCHUIN_AAN)
    .replace(/<\/(?:i|em)\s*>/gi, SCHUIN_UIT);
}

function aantalKeer(tekst: string, stuk: string): number {
  if (!stuk) return 0;
  let n = 0;
  for (let i = tekst.indexOf(stuk); i !== -1; i = tekst.indexOf(stuk, i + stuk.length)) n++;
  return n;
}

export interface Mislukt {
  aanpassing: Aanpassing;
  reden: string;
}

/**
 * Past de wijzigingen op volgorde toe op de tekst van de brief (met opmaak
 * als tekens). Een wijziging die niet past, slaat hij over en komt in
 * `mislukt`; de rest gaat door.
 */
export function pasAanpassingenToe(bron: BronTekst, aanpassingen: readonly Aanpassing[]): { bron: BronTekst; mislukt: Mislukt[] } {
  const uit: BronTekst = { ...bron };
  const mislukt: Mislukt[] = [];
  for (const a of aanpassingen) {
    if (!isFeedbackVeld(a.veld)) {
      mislukt.push({ aanpassing: a, reden: `onbekend veld "${String(a.veld)}"` });
      continue;
    }
    const huidig = naarLeesbaar(uit[a.veld]);
    if (!a.zoek) {
      if (huidig.trim()) mislukt.push({ aanpassing: a, reden: "geen zoektekst, en het veld is niet leeg" });
      else uit[a.veld] = metOpmaak(a.vervang);
      continue;
    }
    const n = aantalKeer(huidig, a.zoek);
    if (n !== 1) {
      mislukt.push({ aanpassing: a, reden: n === 0 ? "de zoektekst staat niet in het veld" : `de zoektekst staat ${n} keer in het veld` });
      continue;
    }
    const i = huidig.indexOf(a.zoek);
    uit[a.veld] = metOpmaak(huidig.slice(0, i) + a.vervang + huidig.slice(i + a.zoek.length));
  }
  return { bron: uit, mislukt };
}

/** Een stuk tekst voor in een reactie: zonder opmaak, op één regel, ingekort. */
export function kortCitaat(tekst: string, max = 160): string {
  const plat = tekst
    .replace(/<a\s+href\s*=\s*(["']).*?\1\s*>/gi, "")
    .replace(/<\/?(?:a|b|strong|i|em)\s*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return plat.length > max ? `${plat.slice(0, max - 1).trimEnd()}…` : plat;
}

/** De melding in de brief-uitkomst als feedback van eerder niet meer op de brief past. */
export function mislukteFeedbackPunt(m: Mislukt): string {
  const a = m.aanpassing;
  const naam = isFeedbackVeld(a.veld) ? VELD_NAAM[a.veld] : "Brief";
  return a.zoek
    ? `Feedback van eerder past niet meer op de brief (${naam}: "${kortCitaat(a.zoek, 80)}" staat er niet precies één keer in). Controleer of die feedback nog nodig is.`
    : `Feedback van eerder past niet meer op de brief (${naam} is niet meer leeg). Controleer of die feedback nog nodig is.`;
}
