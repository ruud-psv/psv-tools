/**
 * Codes voor het fotomoment: de code op het kaartje is de enige sleutel tot
 * de foto. Gedeeld door PSV Tools (codes maken, foto's koppelen) en het
 * script op Bunny (`packages/fotomoment-edge`). Daarom alleen Web-API's
 * (`crypto.getRandomValues`, `crypto.subtle`), geen Node-imports.
 *
 * - 8 tekens uit 31 tekens zonder lookalikes (geen 0/O, 1/I/L): 31^8 ≈ 8,5 × 10^11
 *   mogelijkheden. Met 1.000 kaartjes is de kans per gok ongeveer 1 op 850 miljoen.
 * - Op het kaartje en in de pagina als `ABCD-EFGH`, in de opslag nooit als
 *   tekst: daar staat alleen een hash van event + code.
 */

export const CODE_ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTE = 8;

const CODE_PATROON = new RegExp(`^[${CODE_ALFABET}]{${CODE_LENGTE}}$`);
const SLUG_PATROON = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

export function isGeldigeEventSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SLUG_PATROON.test(slug);
}

/** Codes van buiten (bijv. al gedrukt) mogen elk formaat van letters en cijfers hebben. */
export const MIN_LENGTE = 6;
export const MAX_LENGTE = 24;
const VRIJ_PATROON = new RegExp(`^[A-Z0-9]{${MIN_LENGTE},${MAX_LENGTE}}$`);

/**
 * Maakt van wat iemand intypt of wat een QR-code bevat een kale code:
 * hoofdletters, zonder spaties, streepjes en punten. Een volledige link
 * (`…#code=ABCD-EFGH` of `…?code=…`) mag ook. Geeft `null` als het geen
 * geldige code is (6 tot 24 letters en cijfers).
 */
export function normaliseerCode(invoer: unknown): string | null {
  if (typeof invoer !== "string") return null;
  let tekst = invoer.trim();
  const uitLink = /[#?&]code=([A-Za-z0-9.\s-]+)/.exec(tekst);
  if (uitLink) tekst = uitLink[1];
  const kaal = tekst.toUpperCase().replace(/[\s.-]+/g, "");
  return VRIJ_PATROON.test(kaal) ? kaal : null;
}

/** Een code die Tools zelf maakte: `ABCDEFGH` → `ABCD-EFGH`. Andere codes zoals ze zijn. */
export function toonCode(code: string): string {
  return CODE_PATROON.test(code) ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/**
 * Bezwaren tegen een lijst codes van buiten. `fout` houdt de import tegen,
 * `waarschuwing` niet. Korte of opvolgende codes maken van "privé" alsnog
 * een openbare map, alleen omslachtiger.
 */
export function beoordeelCodes(codes: string[]): { fout?: string; waarschuwing?: string } {
  if (codes.length === 0) return { fout: "Geen codes gevonden." };
  const kort = codes.filter((c) => c.length < 8).length;
  const cijfers = codes.filter((c) => /^\d+$/.test(c)).map(Number).sort((a, b) => a - b);
  let opvolgend = 0;
  for (let i = 1; i < cijfers.length; i++) if (cijfers[i] - cijfers[i - 1] <= 2) opvolgend++;
  if (cijfers.length > 10 && opvolgend > cijfers.length / 2) {
    return { fout: "Deze codes lopen op (zoals 0001, 0002). Dan kan iemand alle foto's bekijken door codes af te lopen. Gebruik willekeurige codes." };
  }
  if (kort > 0) {
    return { waarschuwing: `${kort} code(s) zijn korter dan 8 tekens. Die zijn makkelijker te raden.` };
  }
  return {};
}

/** Eén willekeurige code, met rejection sampling zodat elk teken even vaak voorkomt. */
export function maakCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const grens = 256 - (256 % CODE_ALFABET.length);
  let code = "";
  while (code.length < CODE_LENGTE) {
    for (const byte of random(16)) {
      if (byte >= grens) continue;
      code += CODE_ALFABET[byte % CODE_ALFABET.length];
      if (code.length === CODE_LENGTE) break;
    }
  }
  return code;
}

/** `aantal` nieuwe codes die nog niet in `bestaand` voorkomen. */
export function maakCodes(aantal: number, bestaand: Iterable<string> = []): string[] {
  const gezien = new Set(bestaand);
  const nieuw: string[] = [];
  while (nieuw.length < aantal) {
    const code = maakCode();
    if (gezien.has(code)) continue;
    gezien.add(code);
    nieuw.push(code);
  }
  return nieuw;
}

/**
 * De naam waaronder de foto's van een code in de opslag staan: SHA-256 van
 * event + code, de eerste 32 hextekens. Wie de opslag kan lezen, kan de
 * codes er niet uit halen.
 */
export async function codeSleutel(event: string, code: string): Promise<string> {
  const data = new TextEncoder().encode(`fotomoment:${event}:${code}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  let hex = "";
  for (const b of hash.subarray(0, 16)) hex += b.toString(16).padStart(2, "0");
  return hex;
}

export const isCodeSleutel = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{32}$/.test(s);
export const isFotoId = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9]{6,32}$/.test(s);

/* ------------------------------------------------------------------ */
/* Wat er op Bunny staat (privé storage zone, gedeeld schema)          */
/* ------------------------------------------------------------------ */

export const bunnyPaden = {
  config: (event: string) => `fotomoment/${event}/config.json`,
  /** De hashes van alle gedrukte codes, zodat het script "onbekend" en "nog niet klaar" uit elkaar houdt. */
  geldig: (event: string) => `fotomoment/${event}/geldig.json`,
  code: (event: string, sleutel: string) => `fotomoment/${event}/codes/${sleutel}.json`,
  fotoMap: (event: string, sleutel: string) => `fotomoment/${event}/fotos/${sleutel}/`,
  foto: (event: string, sleutel: string, id: string) => `fotomoment/${event}/fotos/${sleutel}/${id}.jpg`,
  toestemmingMap: (event: string) => `fotomoment/${event}/toestemming/`,
  toestemming: (event: string, sleutel: string) => `fotomoment/${event}/toestemming/${sleutel}.json`,
};

/** `config.json`: wat het script per event moet weten. Geen codes, geen e-mailadressen. */
export interface EventConfig {
  schema: 1;
  event: string;
  actief: boolean;
  /** ISO-datum (JJJJ-MM-DD): tot en met deze dag kun je een nieuwe code openen. */
  einde: string;
  /** Pagina's die het script mogen aanroepen. */
  origins: string[];
  /** Versie van de toestemmingsteksten in de widget; gaat mee in het logboek. */
  tekstversie: string;
  gepubliceerdOp: string;
}

export interface CodeFoto {
  id: string;
  breedte: number;
  hoogte: number;
}

/** `codes/<sleutel>.json`: de foto's bij een code, of dat ze zijn verwijderd. */
export interface CodeBestand {
  fotos: CodeFoto[];
  gekoppeldOp: string;
  verwijderdOp?: string;
}

export type GebeurtenisSoort = "bekijken" | "promotie-aan" | "promotie-uit" | "verwijderd";

export interface Gebeurtenis {
  soort: GebeurtenisSoort;
  /** ISO-tijdstempel van het script. */
  tijd: string;
  /** Welke versie van de tekst bij het vinkje stond. */
  tekst: string;
}

/** `toestemming/<sleutel>.json`: het logboek per code. Alleen het script schrijft het. */
export interface Logboek {
  gebeurtenissen: Gebeurtenis[];
}

/** De laatste stand van de opt-in voor promotie, uit het logboek. */
export function promotieAan(logboek: Logboek | null): boolean {
  const laatste = [...(logboek?.gebeurtenissen ?? [])]
    .reverse()
    .find((g) => g.soort === "promotie-aan" || g.soort === "promotie-uit");
  return laatste?.soort === "promotie-aan";
}

/** Samenvatting van een logboek, voor het overzicht en de export. */
export function vatSamen(logboek: Logboek | null) {
  const g = logboek?.gebeurtenissen ?? [];
  const eerste = (soort: GebeurtenisSoort) => g.find((x) => x.soort === soort)?.tijd ?? null;
  const promotie = promotieAan(logboek);
  const laatstePromotie = [...g].reverse().find((x) => x.soort === "promotie-aan" || x.soort === "promotie-uit");
  return {
    eersteBekeken: eerste("bekijken"),
    keerBekeken: g.filter((x) => x.soort === "bekijken").length,
    promotie,
    promotieSinds: promotie ? (laatstePromotie?.tijd ?? null) : null,
    promotieIngetrokken: !promotie && laatstePromotie ? laatstePromotie.tijd : null,
    verwijderd: eerste("verwijderd"),
  };
}
