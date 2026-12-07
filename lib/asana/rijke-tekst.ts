/**
 * De beschrijving van een Asana-taak als opgemaakte tekst (`html_notes`) naar
 * gewone regels, zoals de brief-lezer ze verwacht. In platte tekst (`notes`)
 * gaat er te veel verloren: van een link blijft alleen de URL over (de tekst
 * op een knop valt weg), doorgestreepte tekst ("~~Ja /~~ Nee") staat er
 * gewoon, en vet en cursief verdwijnen.
 *
 * Opmaak blijft bewaard met tekens uit het privégebied van Unicode, die in
 * een brief niet voorkomen:
 *
 * - vet: `VET_AAN … VET_UIT`, cursief: `SCHUIN_AAN … SCHUIN_UIT`;
 * - een link: `LINK_AAN url LINK_TEKST tekst LINK_UIT`.
 *
 * Doorgestreepte tekst valt weg. Tabellen worden regels (elke cel een eigen
 * regel, een lege regel na elke tabel), lijsten krijgen "• ", een
 * horizontale lijn wordt een regel streepjes en een ingevoegde afbeelding de
 * link naar de bijlage, zoals in de platte tekst.
 */

export const VET_AAN = "";
export const VET_UIT = "";
export const SCHUIN_AAN = "";
export const SCHUIN_UIT = "";
export const LINK_AAN = "";
export const LINK_TEKST = "";
export const LINK_UIT = "";

/** Een link in de tekst: groep 1 de URL, groep 2 de tekst. */
export const LINK = /([^]*)([^]*)/g;
const OPMAAK = /[-]/g;

const STREEP = "-".repeat(40);

export interface RijkeBrief {
  /** De regels van de brief, met opmaak als tekens (zie boven). */
  tekst: string;
  /** De bijlagen die als afbeelding in de beschrijving staan (zoals "Beeld" in de Creative Brief). */
  beeldenInTekst: string[];
}

const ENTITEITEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function ontsnap(tekst: string): string {
  return tekst.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (heel, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : heel;
    }
    return ENTITEITEN[code.toLowerCase()] ?? heel;
  });
}

function attribuut(tag: string, naam: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${naam}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? ontsnap(m[2] ?? m[3] ?? "") : undefined;
}

/** Zet de opgemaakte beschrijving van een taak om in regels met opmaak-tekens. */
export function htmlNaarBrief(html: string): RijkeBrief {
  const beeldenInTekst: string[] = [];
  let uit = "";
  /** Diepte van doorgestreepte tekst: alles daarbinnen valt weg. */
  let doorgestreept = 0;
  /** De open link, als die er is: de tekst wordt apart verzameld. */
  let link: { url: string; tekst: string; type?: string } | null = null;
  const lijsten: { soort: "ul" | "ol"; n: number }[] = [];

  const schrijf = (tekst: string) => {
    if (doorgestreept) return;
    if (link) link.tekst += tekst;
    else uit += tekst;
  };

  for (const deel of html.replace(/\r\n?/g, "\n").split(/(<[^>]*>)/)) {
    if (!deel) continue;
    if (deel[0] !== "<") {
      schrijf(ontsnap(deel));
      continue;
    }
    const m = deel.match(/^<\s*(\/?)\s*([a-z0-9]+)/i);
    if (!m) continue;
    const sluit = m[1] === "/";
    const naam = m[2].toLowerCase();

    if (naam === "s" || naam === "del" || naam === "strike") {
      doorgestreept = Math.max(0, doorgestreept + (sluit ? -1 : 1));
      continue;
    }
    switch (naam) {
      case "strong":
      case "b":
        schrijf(sluit ? VET_UIT : VET_AAN);
        break;
      case "em":
      case "i":
        schrijf(sluit ? SCHUIN_UIT : SCHUIN_AAN);
        break;
      case "a":
        if (!sluit) {
          link = { url: attribuut(deel, "href") ?? "", tekst: "", type: attribuut(deel, "data-asana-type") };
        } else if (link) {
          const { url, tekst, type } = link;
          link = null;
          const schoon = tekst.replace(OPMAAK, "");
          // Een vermelding van een taak, project of persoon: alleen de naam.
          if (type || !url) schrijf(schoon);
          else schrijf(`${LINK_AAN}${url.replace(/[-]/g, "")}${LINK_TEKST}${schoon}${LINK_UIT}`);
        }
        break;
      case "img": {
        const gid = attribuut(deel, "data-asana-gid");
        if (gid) {
          beeldenInTekst.push(gid);
          schrijf(`https://app.asana.com/app/asana/-/get_asset?asset_id=${gid}`);
        }
        break;
      }
      case "br":
        schrijf("\n");
        break;
      case "hr":
        schrijf(`\n${STREEP}\n`);
        break;
      case "td":
      case "th":
        if (sluit) schrijf("\n");
        break;
      case "table":
        if (sluit) schrijf("\n");
        break;
      case "ul":
      case "ol":
        if (sluit) lijsten.pop();
        else lijsten.push({ soort: naam, n: 0 });
        break;
      case "li":
        if (sluit) {
          schrijf("\n");
        } else {
          const lijst = lijsten[lijsten.length - 1];
          if (lijst?.soort === "ol") schrijf(`${++lijst.n}. `);
          else schrijf("• ");
        }
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
      case "p":
      case "div":
      case "pre":
      case "blockquote":
        if (sluit) schrijf("\n");
        break;
      default:
      // body, u, mark, span, code, object …: alleen de tekst.
    }
  }
  if (link) uit += link.tekst;

  return { tekst: uit, beeldenInTekst: [...new Set(beeldenInTekst)] };
}

/** Lijkt de tekst van een link zelf een adres? Dan is het geen knoptekst. */
export function isAdres(tekst: string): boolean {
  return /^\s*(?:https?:\/\/|www\.)\S+\s*$/i.test(tekst) || /^\s*[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?\s*$/i.test(tekst);
}

/**
 * Zonder opmaak, voor velden als onderwerp en doelgroep: een link wordt zijn
 * URL (als de tekst een adres is) of "tekst url".
 */
export function zonderOpmaak(tekst: string): string {
  return tekst
    .replace(LINK, (_, url: string, linkTekst: string) =>
      !linkTekst.trim() || isAdres(linkTekst) || linkTekst.trim() === url ? url : `${linkTekst} ${url}`
    )
    .replace(OPMAAK, "");
}

/** Alleen de tekst die je leest: een link wordt zijn tekst. */
export function leesbareTekst(tekst: string): string {
  return tekst.replace(LINK, (_, url: string, linkTekst: string) => linkTekst.trim() || url).replace(OPMAAK, "");
}
