/**
 * De XML van Maileon lezen voor de enquêtemoeheid-analyse. Puur, zonder
 * XML-bibliotheek, zoals de rest van `lib/maileon`.
 *
 * Uit een rapportpagina (`/reports/recipients`, `/reports/clicks/unique`,
 * `/reports/unsubscriptions`) halen we per regel alleen het contact-ID, de
 * anonymous-vlag en de tijd. E-mailadressen staan wel in de antwoorden, maar
 * worden hier niet gelezen: ze verlaten deze functie nooit.
 */

function decodeer(tekst: string): string {
  // In CDATA staat alles letterlijk.
  const cdata = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(tekst);
  if (cdata) return cdata[1].trim();
  return tekst
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function zonderKop(xml: string): string {
  return xml.replace(/<\?xml[\s\S]*?\?>/, "").replace(/<!--[\s\S]*?-->/g, "").trim();
}

/** De naam van het root-element en die van zijn eerste kind. */
function rootEnKind(xml: string): { root: string | null; kind: string | null } {
  const schoon = zonderKop(xml);
  const root = /^<([\w:-]+)[^>]*?(\/?)>/.exec(schoon);
  if (!root || root[2] === "/") return { root: root?.[1] ?? null, kind: null };
  const rest = schoon.slice(root[0].length);
  const kind = /<([\w:-]+)/.exec(rest);
  return { root: root[1], kind: kind && kind[1] !== root[1] ? kind[1] : null };
}

function blokken(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>|<${tag}(?:\\s[^>]*)?/>`, "g"))].map((m) => m[0]);
}

export interface RapportRegel {
  /** Contact-ID, of null als de regel er geen heeft. */
  contactId: number | null;
  /** `<contact anonymous="true">`; zo'n contact kan toch een ID hebben. */
  anoniem: boolean;
  /** `<timestamp>` van de regel, zoals Maileon hem geeft; leeg als die er niet is. */
  tijd: string;
}

/**
 * De regels van één rapportpagina. Een regel zonder `<contact>` telt mee als
 * anoniem zonder ID, net als in de referentie-implementatie.
 */
export function leesRapportPagina(xml: string): RapportRegel[] {
  const { kind } = rootEnKind(xml);
  if (!kind) return [];
  return blokken(xml, kind).map((regel) => {
    const contact = /<contact(\s[^>]*)?(?:\/>|>([\s\S]*?)<\/contact>)/.exec(regel);
    const tijd = /<timestamp(?:\s[^>]*)?>([\s\S]*?)<\/timestamp>/.exec(regel)?.[1];
    if (!contact) return { contactId: null, anoniem: true, tijd: tijd ? decodeer(tijd) : "" };
    const anoniem = /\banonymous\s*=\s*["']true["']/i.test(contact[1] ?? "");
    const id = /<id(?:\s[^>]*)?>\s*(\d+)\s*<\/id>/.exec(contact[2] ?? "")?.[1];
    return { contactId: id ? Number(id) : null, anoniem, tijd: tijd ? decodeer(tijd) : "" };
  });
}

/** Tekst van het root-element, bijvoorbeeld `<subject><![CDATA[Doe mee]]></subject>`; anders de kale tekst. */
export function leesTekst(xml: string): string {
  const schoon = zonderKop(xml);
  const m = /^<([\w:-]+)[^>]*>([\s\S]*)<\/\1>\s*$/.exec(schoon);
  if (m) return decodeer(m[2]);
  if (/^<[\w:-]+[^>]*\/>$/.test(schoon)) return "";
  return decodeer(schoon);
}

/* ---------- Structuur voor de API-proef ---------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Wat voor waarde het is, zonder de waarde zelf. */
function soortWaarde(waarde: string): string {
  const w = decodeer(waarde);
  if (w === "") return "‹leeg›";
  if (/^(true|false)$/i.test(w)) return w.toLowerCase();
  if (EMAIL.test(w)) return "‹e-mail›";
  if (/^-?\d+$/.test(w)) return "‹getal›";
  if (/^-?\d+\.\d+$/.test(w)) return "‹decimaal›";
  if (/^\d{4}-\d{2}-\d{2}/.test(w)) return "‹datum/tijd›";
  return `‹tekst, ${w.length} tekens›`;
}

/**
 * De opbouw van een XML-antwoord, met de waarden vervangen door hun soort
 * (‹getal›, ‹e-mail›, ‹datum/tijd›, …). Van een lijst alleen de eerste regel,
 * met het aantal erbij. Bedoeld om de echte structuur van Maileon vast te
 * leggen zonder persoonsgegevens te tonen.
 */
export function xmlStructuur(xml: string, maxRegels = 80): string {
  const schoon = zonderKop(xml);
  if (!schoon.startsWith("<")) return soortWaarde(schoon);
  const { root, kind } = rootEnKind(schoon);
  const aantal = kind ? blokken(schoon, kind).length : 0;
  // Alleen de eerste regel van de lijst laten zien.
  let deel = schoon;
  if (root && kind && aantal > 0) {
    const eerste = blokken(schoon, kind)[0];
    const kop = /^<[^>]+>/.exec(schoon)![0];
    deel = `${kop}${eerste}</${root}>`;
  }

  const regels: string[] = [];
  let diepte = 0;
  const tokens = deel.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g);
  let open: { naam: string; regel: number } | null = null;
  for (const t of tokens) {
    const [, cdata, sluit, naam, attrs = "", zelf, tekst] = t;
    const waarde = cdata ?? tekst;
    if (waarde !== undefined) {
      if (waarde.trim() === "") continue;
      if (open) regels[open.regel] += soortWaarde(waarde);
      continue;
    }
    const attrTekst = [...attrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
      .map(([, n, a, b]) => ` ${n}="${/^(true|false)$/i.test(a ?? b ?? "") ? (a ?? b) : "…"}"`)
      .join("");
    if (sluit) {
      diepte = Math.max(0, diepte - 1);
      if (open && open.naam === naam) {
        regels[open.regel] += `</${naam}>`;
      } else {
        regels.push(`${"  ".repeat(diepte)}</${naam}>`);
      }
      open = null;
    } else if (zelf) {
      regels.push(`${"  ".repeat(diepte)}<${naam}${attrTekst}/>`);
      open = null;
    } else {
      regels.push(`${"  ".repeat(diepte)}<${naam}${attrTekst}>`);
      open = { naam, regel: regels.length - 1 };
      diepte++;
    }
    if (regels.length >= maxRegels) {
      regels.push("…");
      break;
    }
  }
  if (kind && aantal > 1) regels.push(`(${aantal} × <${kind}> op deze pagina; alleen de eerste getoond)`);
  return regels.join("\n");
}
