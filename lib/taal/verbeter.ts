import { OPMAAK, PLEK, REGELS, SLOTTEKEN_REGELS } from "./regels";

/**
 * De taalcontrole: past de vaste regels uit `regels.ts` toe op een tekst en
 * zegt wat er veranderde. Puur (geen netwerk), zodat de pagina in de browser
 * en de automaat op de server precies hetzelfde doen.
 *
 * Twee stappen, omdat de brief-lezer de opbouw van een mail afleidt uit de
 * tekst zelf (een korte regel zonder punt is een titel):
 *
 * - `verbeterTekens` verandert alleen tekens binnen een regel: spaties,
 *   leestekens, emoji, bedragen, tijden, wedstrijden en namen. Er komen geen
 *   regels bij of af, en het laatste teken van een regel blijft hetzelfde
 *   soort teken, zodat de opbouw gelijk blijft.
 * - `metSlotteken` zet een punt (of dubbele punt) achter een regel waarvan de
 *   rol al bekend is: een gewone alinea of de footer. Nooit achter een titel,
 *   knop of opsomming; dat beslist de aanroeper.
 *
 * Links, e-mailadressen, Maileon-tokens (`[[…]]`, `{VOORNAAM}`) en
 * placeholders (`<KORTINGSCODE>`) blijven altijd zoals ze zijn.
 */

export interface Wijziging {
  /** Het `id` van de regel. */
  regel: string;
  /** De uitleg van de regel, voor de reactie. */
  uitleg: string;
  /** Een stukje tekst rond de verbetering, zoals het nu is: `…bekeravontuur! 🏆 We nemen…`. */
  fragment: string;
}

/** Wat de regels overslaan: het adres van een link, adressen, e-mail, tokens en placeholders. */
const BESCHERMD = new RegExp(
  [
    String.raw`(?<=)[^]+`,
    String.raw`(?:https?:\/\/|www\.|mailto:)[^\s-]+`,
    String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`,
    String.raw`\b(?:[a-z0-9-]+\.)+(?:nl|com|eu|org|net|be|de|tv|app|info)\b(?:\/[^\s-]*)?`,
    String.raw`\[\[[^\]\n]*\]\]`,
    String.raw`\{[^{}\n]{1,40}\}`,
    String.raw`<[^<>\n]{1,60}>`,
  ].join("|"),
  "gu"
);

const ZICHTBAAR_LINK = /([^]*)([^]*)/gu;
const OPMAAK_TEKENS = new RegExp(`[${OPMAAK}]`, "gu");

/** Een stukje tekst rond een plek, met de beschermde stukken terug en zonder opmaaktekens. */
function fragment(tekst: string, begin: number, eind: number, segmenten: string[]): string {
  const WOORDEN = 4;
  // Alleen de regel van de verbetering zelf.
  const voor = tekst.slice(0, begin).split("\n").pop()!.split(/(?<=\s)/u);
  const na = tekst.slice(eind).split("\n")[0].split(/(?=\s)/u);
  const links = voor.slice(-WOORDEN).join("");
  const rechts = na.slice(0, WOORDEN).join("");
  let k = (tekst.slice(0, begin - links.length).match(new RegExp(PLEK, "gu")) ?? []).length;
  const stuk = `${links}${tekst.slice(begin, eind)}${rechts}`
    .replace(new RegExp(PLEK, "gu"), () => segmenten[k++] ?? "")
    .replace(ZICHTBAAR_LINK, (_, url: string, linkTekst: string) => linkTekst.trim() || url)
    .replace(OPMAAK_TEKENS, "")
    .replace(/\s+/gu, " ")
    .trim();
  return `${voor.length > WOORDEN ? "…" : ""}${stuk}${na.length > WOORDEN ? "…" : ""}`;
}

/** Past alle regels toe op een tekst (ook met meer regels). Twee keer toepassen geeft hetzelfde. */
export function verbeterTekens(tekst: string): { tekst: string; wijzigingen: Wijziging[] } {
  if (!tekst || tekst.includes(PLEK)) return { tekst, wijzigingen: [] };
  const segmenten: string[] = [];
  let t = tekst.replace(BESCHERMD, (s) => {
    segmenten.push(s);
    return PLEK;
  });
  const gevonden: { regel: string; uitleg: string; invoer: string; begin: number; eind: number }[] = [];

  for (const regel of REGELS) {
    const invoer = t;
    let verschuiving = 0;
    const plekken: { begin: number; eind: number }[] = [];
    t = invoer.replace(regel.patroon, (...args: unknown[]) => {
      const treffer = args[0] as string;
      const positie = args.findIndex((a, i) => i > 0 && typeof a === "number");
      const offset = args[positie] as number;
      const groepen = args.slice(1, positie) as (string | undefined)[];
      const nieuw = regel.vervang(treffer, groepen, offset, invoer);
      if (nieuw !== treffer && !regel.stil) {
        plekken.push({ begin: offset + verschuiving, eind: offset + verschuiving + nieuw.length });
        verschuiving += nieuw.length - treffer.length;
      }
      return nieuw;
    });
    for (const p of plekken) gevonden.push({ regel: regel.id, uitleg: regel.uitleg, invoer: t, ...p });
  }

  // Elk beschermd stuk moet er nog precies zo staan; anders liever niets veranderen.
  if ((t.match(new RegExp(PLEK, "gu")) ?? []).length !== segmenten.length) return { tekst, wijzigingen: [] };
  const wijzigingen = gevonden.map((g) => ({ regel: g.regel, uitleg: g.uitleg, fragment: fragment(g.invoer, g.begin, g.eind, segmenten) }));
  let k = 0;
  return { tekst: t.replace(new RegExp(PLEK, "gu"), () => segmenten[k++]), wijzigingen };
}

/** Eindigt de tekst (zoals je hem leest) op iets dat geen punt mag krijgen: een link, token of placeholder? */
const EINDIGT_BESCHERMD = new RegExp(`(?:${BESCHERMD.source})\\s*$`, "u");

/**
 * Zet een punt of dubbele punt achter een regel die op een letter of cijfer
 * eindigt en uit minstens drie woorden bestaat (een kortere regel is eerder
 * een kopje). Niet na een link, token of placeholder.
 */
export function metSlotteken(regel: string, teken: "." | ":"): { regel: string; wijziging?: Wijziging } {
  const zichtbaar = regel.replace(ZICHTBAAR_LINK, (_, url: string, linkTekst: string) => linkTekst.trim() || url).replace(OPMAAK_TEKENS, "").trim();
  if (!/[\p{L}\p{N}]$/u.test(zichtbaar)) return { regel };
  if (zichtbaar.split(/\s+/u).length < 3) return { regel };
  if (EINDIGT_BESCHERMD.test(zichtbaar)) return { regel };

  const eind = regel.trimEnd().length;
  const nieuw = `${regel.slice(0, eind)}${teken}${regel.slice(eind)}`;
  const soort = teken === "." ? SLOTTEKEN_REGELS.punt : SLOTTEKEN_REGELS.dubbelePunt;
  return { regel: nieuw, wijziging: { regel: soort.id, uitleg: soort.uitleg, fragment: fragment(nieuw, eind, eind + 1, []) } };
}
