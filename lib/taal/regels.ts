import { CLUBS, EIGENNAMEN } from "./woordenlijst";

/**
 * De vaste taalregels: echte fouten (spaties, leestekens) en de huisstijl uit
 * Het Rood-Witte Boekje (bedragen, tijden, wedstrijden, namen). Ze verbeteren
 * alleen wat zeker fout is, en veranderen nooit de inhoud of de toon.
 *
 * Elke regel heeft voorbeelden: `voorbeelden` (fout → goed) en
 * `nietAanraken` (blijft zoals het is). `regels.test.ts` draait ze allemaal.
 *
 * De regels zien de tekst zoals `verbeter.ts` hem aanlevert: links,
 * e-mailadressen, Maileon-tokens en plekken als `<KORTINGSCODE>` zijn dan al
 * vervangen door één teken (`PLEK`), en de opmaaktekens van
 * `lib/asana/rijke-tekst.ts` (vet, cursief, link) staan er nog tussen. Daar
 * kijken de regels doorheen.
 */

/** Een plek die de regels niet mogen aanraken (een link, token of placeholder). */
export const PLEK = "";
/** De opmaaktekens van `lib/asana/rijke-tekst.ts` (U+E000 tot U+E006). */
export const OPMAAK = "-";
/** Opmaak die sluit (vet, cursief, link): een spatie hoort erna. */
const SLUIT = "";
/** Opmaak die opent (vet, cursief): een spatie hoort ervoor. */
const OPEN = "";

/** Een emoji, met huidskleur, variatieteken of samenstelling; geen ©, ® of ™. Ook vlaggen. */
const EMOJI = String.raw`(?:(?![©®™])\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?|[\u{1F3FB}-\u{1F3FF}])*|[\u{1F1E6}-\u{1F1FF}]{2})`;

export interface TaalRegel {
  id: string;
  /** Wat er is verbeterd, in gewone taal: zo staat het in de reactie in Asana. */
  uitleg: string;
  /** De paragraaf in Het Rood-Witte Boekje, als de regel daaruit komt. */
  bron?: string;
  patroon: RegExp;
  /** De nieuwe tekst voor een treffer. `invoer` is de hele tekst, `positie` waar de treffer begint. */
  vervang: (treffer: string, groepen: (string | undefined)[], positie: number, invoer: string) => string;
  voorbeelden: [fout: string, goed: string][];
  nietAanraken: string[];
  /** Verbeteren zonder het te melden: in de mail zie je het verschil niet. */
  stil?: boolean;
}

const escape = (tekst: string) => tekst.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Langste eerst, zodat "Jong PSV" voor "PSV" gaat en "FC Twente" voor "Twente". */
const alternatief = (namen: string[]) => [...namen].sort((a, b) => b.length - a.length).map(escape).join("|");
const isHoofdletters = (tekst: string) => tekst === tekst.toUpperCase() && tekst !== tekst.toLowerCase();

const NAAM_PER_SCHRIJFWIJZE = new Map<string, string>(
  EIGENNAMEN.flatMap((n) => [n.goed, ...(n.ook ?? [])].map((s) => [s.toLowerCase(), n.goed] as [string, string]))
);

/** Het eerste zichtbare teken vóór `positie` (opmaak overgeslagen). */
function tekenVoor(invoer: string, positie: number): string {
  let i = positie - 1;
  while (i >= 0 && /[-]/.test(invoer[i])) i--;
  return i >= 0 ? invoer[i] : "";
}

/** Het eerste zichtbare teken vanaf `positie` (opmaak overgeslagen). */
function tekenNa(invoer: string, positie: number): string {
  let i = positie;
  while (i < invoer.length && /[-]/.test(invoer[i])) i++;
  return invoer.slice(i, i + 2).match(/^[\s\S]/u)?.[0] ?? "";
}

export const REGELS: TaalRegel[] = [
  {
    id: "wedstrijd",
    uitleg: "Wedstrijd met een kort streepje en spaties, zoals in het Rood-Witte Boekje",
    bron: "2.7",
    patroon: new RegExp(
      String.raw`(?<![\p{L}\p{N}])(${alternatief(CLUBS)})[ \t]*(?:-{1,2}|–|—)[ \t]*(${alternatief(CLUBS)})(?![\p{L}\p{N}])`,
      "gu"
    ),
    vervang: (_, [thuis, uit]) => `${thuis} - ${uit}`,
    voorbeelden: [
      ["Tot ziens bij PSV-Vitesse!", "Tot ziens bij PSV - Vitesse!"],
      ["mee naar PSV – Vitesse?", "mee naar PSV - Vitesse?"],
      ["Real Madrid—PSV", "Real Madrid - PSV"],
      ["PSV Vrouwen-Ajax", "PSV Vrouwen - Ajax"],
      ["PSV-VVV-Venlo", "PSV - VVV-Venlo"],
    ],
    nietAanraken: ["PSV - Vitesse", "PSV-supporters", "PSV-Vitessenaar", "de PSV-selectie", "Ajax-fans"],
  },
  {
    id: "lang-streepje",
    uitleg: "Kort streepje (–) in plaats van een lang streepje (—)",
    bron: "2.7",
    patroon: /(?<=\S)[ \t]*—[ \t]*(?=\S)/gu,
    vervang: () => " – ",
    voorbeelden: [
      ["We zijn er klaar voor—jij ook?", "We zijn er klaar voor – jij ook?"],
      ["Morgen — eindelijk — is het zover.", "Morgen – eindelijk – is het zover."],
    ],
    nietAanraken: ["Morgen – eindelijk – is het zover.", "— begin van een regel"],
  },
  {
    id: "stadion",
    uitleg: "Philips Stadion in plaats van PSV-stadion, zoals in het Rood-Witte Boekje",
    bron: "3.2",
    patroon: /(?<![\p{L}\p{N}])psv[- ]?stadion(?![\p{L}\p{N}])/giu,
    vervang: (treffer) => (isHoofdletters(treffer) ? "PHILIPS STADION" : "Philips Stadion"),
    voorbeelden: [
      ["in het PSV-stadion", "in het Philips Stadion"],
      ["in het PSV Stadion", "in het Philips Stadion"],
      ["NAAR HET PSV STADION", "NAAR HET PHILIPS STADION"],
    ],
    nietAanraken: ["in het Philips Stadion", "de PSV Stadiontour", "het stadion"],
  },
  {
    id: "naam",
    uitleg: "Schrijfwijze van een naam, zoals in het Rood-Witte Boekje",
    bron: "2.2 en 3",
    patroon: new RegExp(
      String.raw`(?<![\p{L}\p{N}#@/_])(?:${alternatief([...NAAM_PER_SCHRIJFWIJZE.keys()])})(?![\p{L}\p{N}@_])`,
      "giu"
    ),
    vervang: (treffer) => {
      const goed = NAAM_PER_SCHRIJFWIJZE.get(treffer.toLowerCase()) ?? treffer;
      // Helemaal in hoofdletters (een knop, een kop): zo laten.
      return isHoofdletters(treffer) && treffer.toUpperCase() === goed.toUpperCase() ? treffer : goed;
    },
    voorbeelden: [
      ["Bestel in de Fanstore", "Bestel in de FANstore"],
      ["bij de fan store", "bij de FANstore"],
      ["de Eurojackpot KNVB beker", "de Eurojackpot KNVB Beker"],
      ["in de KNVB-beker", "in de KNVB Beker"],
      ["alle Psv-supporters", "alle PSV-supporters"],
      ["als echte PSVer", "als echte PSV'er"],
      ["de champions league", "de Champions League"],
      ["in de eredivisie", "in de Eredivisie"],
      ["PSV vrouwen speelt", "PSV Vrouwen speelt"],
    ],
    nietAanraken: [
      "NAAR DE FANSTORE",
      "FANstore-punten",
      "eredivisieclubs",
      "de bekerwedstrijd",
      "KNVB-bekerduel",
      "#psv",
      "@psv",
      "een jong PSV-team",
      "PSV'er",
    ],
  },
  {
    id: "bedrag",
    uitleg: "Bedrag zoals in het Rood-Witte Boekje",
    bron: "2.7",
    patroon: /€[ \t ]*(\d{1,3}(?:\.\d{3})+|\d+)(?:([,.])(\d{2})(?!\d)|,-{1,2}|,–)?/gu,
    vervang: (treffer, [euro, , centen], positie, invoer) => {
      if (centen && centen !== "00") return `€ ${euro},${centen}`;
      const erna = invoer.slice(positie + treffer.length);
      // Aan het eind van een zin of vóór een leesteken korter: "vanaf € 15." in plaats van "€ 15,-.".
      const kort =
        /^[-]*(?:[.!?,;:](?!\d)|[ \t]*(?:\n|$))/u.test(erna) ||
        /^[ \t]*(?:miljoen|miljard|duizend|mln|mld|[-–][ \t]*€?[ \t]*\d)/iu.test(erna);
      return kort ? `€ ${euro}` : `€ ${euro},-`;
    },
    voorbeelden: [
      ["Scoor jouw tickets al vanaf €15.", "Scoor jouw tickets al vanaf € 15."],
      ["vanaf € 15,-.", "vanaf € 15."],
      ["Tickets van €15 per stuk", "Tickets van € 15,- per stuk"],
      ["voor slechts €12,50 per stuk", "voor slechts € 12,50 per stuk"],
      ["voor €12.50 per stuk", "voor € 12,50 per stuk"],
      ["€15,00 per stuk", "€ 15,- per stuk"],
      ["kost €15, kinderen betalen €7,50.", "kost € 15, kinderen betalen € 7,50."],
      ["(vanaf €15)", "(vanaf € 15,-)"],
      ["al €2 miljoen opgehaald", "al € 2 miljoen opgehaald"],
      ["prijs €1.500 per seizoen", "prijs € 1.500,- per seizoen"],
    ],
    nietAanraken: ["vanaf € 15,- per stuk", "vanaf € 15.", "€ 7,50", "15 euro"],
  },
  {
    id: "tijd",
    uitleg: "Tijd zoals in het Rood-Witte Boekje",
    bron: "2.7",
    patroon: /(?<![\d.,:])([01]?\d|2[0-3])([:.])([0-5]\d)(?![\d:])(?:([ \t]?)(uur|u)(?![\p{L}]))?/gu,
    vervang: (treffer, [uur, , minuten, , u]) => `${uur}.${minuten}${u ? " uur" : ""}`,
    voorbeelden: [
      ["om 21:00 uur", "om 21.00 uur"],
      ["vanaf 20:45 de voorbeschouwing", "vanaf 20.45 de voorbeschouwing"],
      ["om 21.00u in het stadion", "om 21.00 uur in het stadion"],
      ["om 21:00 u", "om 21.00 uur"],
    ],
    nietAanraken: ["om 21.00 uur", "06-11-2019", "seizoen 2026-2027", "€ 12,50", "1:0 voor PSV", "versie 1.2.30"],
  },
  {
    id: "spatie-voor-leesteken",
    uitleg: "Geen spatie vóór een leesteken",
    patroon: new RegExp(
      String.raw`(?<=\p{L}[${OPMAAK}]*)[ \t]+(?=[${OPMAAK}]*(?:[,;:!?](?=[\s${OPMAAK}]|$|\p{L})|\.(?!\.)(?=[\s${OPMAAK}]|$|\p{Lu})))`,
      "gu"
    ),
    vervang: () => "",
    voorbeelden: [
      ["Ben jij erbij ?", "Ben jij erbij?"],
      ["Let op : de poort", "Let op: de poort"],
      ["morgen , en", "morgen, en"],
      ["We gaan ervoor !", "We gaan ervoor!"],
    ],
    nietAanraken: ["We gaan ... winnen", "PSV - Vitesse", "1 : 0", "Ja / Nee", "Top :)"],
  },
  {
    id: "spatie-na-leesteken",
    uitleg: "Spatie na een leesteken",
    patroon: new RegExp(
      String.raw`(?<=\p{L}\p{L}[${OPMAAK}]*)([.!?]+)([${SLUIT}]*)(?=[${OPEN}]*\p{Lu})|(?<=\p{L}[${OPMAAK}]*)([,;:])([${SLUIT}]*)(?=[${OPEN}]*\p{L})`,
      "gu"
    ),
    vervang: (_, [zin, sluitZin, komma, sluitKomma]) => `${zin ?? komma}${(zin ? sluitZin : sluitKomma) ?? ""} `,
    voorbeelden: [
      ["We nemen het op tegen Vitesse.De winnaar", "We nemen het op tegen Vitesse. De winnaar"],
      ["Ben jij erbij?Scoor dan", "Ben jij erbij? Scoor dan"],
      ["Samen op jacht,samen sterk", "Samen op jacht, samen sterk"],
      ["Let op:de poort", "Let op: de poort"],
    ],
    nietAanraken: ["o.a. De Herdgang", "21.00 uur", "€ 12,50", "Ja/Nee", "seizoen 2026-2027"],
  },
  {
    id: "emoji",
    uitleg: "Spatie rond een emoji",
    patroon: new RegExp(EMOJI, "gu"),
    vervang: (treffer, _, positie, invoer) => {
      const voor = /[\p{L}\p{N}.!?,:;]/u.test(tekenVoor(invoer, positie)) ? " " : "";
      const na = /[\p{L}\p{N}]/u.test(tekenNa(invoer, positie + treffer.length)) ? " " : "";
      return `${voor}${treffer}${na}`;
    },
    voorbeelden: [
      ["Morgen start ons bekeravontuur!🏆We nemen het", "Morgen start ons bekeravontuur! 🏆 We nemen het"],
      ["de Eurojackpot KNVB Beker!🏆", "de Eurojackpot KNVB Beker! 🏆"],
      ["🎟️Belangrijke ticketinformatie", "🎟️ Belangrijke ticketinformatie"],
      ["Op naar de finale🇳🇱", "Op naar de finale 🇳🇱"],
    ],
    nietAanraken: ["Op naar de beker! 🏆", "🏆🏆🏆", "Philips®", "PSV™", "staat op de planning! ⚔️ Woensdag", "👍🏽 Top"],
  },
  {
    id: "dubbele-spatie",
    uitleg: "Eén spatie in plaats van meer",
    // In HTML zie je meer spaties als één; de melding zou alleen ruis zijn.
    stil: true,
    patroon: /(?<=\S) {2,}(?=\S)/gu,
    vervang: () => " ",
    voorbeelden: [["Ben jij  erbij?", "Ben jij erbij?"]],
    // Inspringen aan het begin van een regel betekent in de brief: een opsomming.
    nietAanraken: ["    Voor deze wedstrijd ontvang je", "Ben jij erbij?"],
  },
];

/** Regels die `verbeter.ts` zelf toepast, met hun uitleg voor de reactie. */
export const SLOTTEKEN_REGELS = {
  punt: { id: "slotpunt", uitleg: "Punt aan het eind" },
  dubbelePunt: { id: "slot-dubbele-punt", uitleg: "Dubbele punt vóór een lijst" },
} as const;
