import { createHash, randomBytes } from "crypto";
import { put, del, get, list } from "@vercel/blob";
import type { AssistentCreative } from "@/lib/assistent/creative-tools";

/**
 * Gesprekken met de kennisbank-assistent, per collega bewaard. Eén blob per
 * gesprek onder een map die is afgeleid van het e-mailadres
 * (`kennisbank-gesprekken/<hash>/<id>.json`), zodat je alleen je eigen
 * gesprekken ziet en twee mensen elkaar niet overschrijven. Zelfde patroon
 * als `lib/mail-builder/mails.ts`.
 */

const PREFIX = "kennisbank-gesprekken/";
const ID_RE = /^[a-f0-9]{32}$/;
/** Zoveel gesprekken toont de zijbalk; oudere blijven bewaard maar staan er niet in. */
const MAX_IN_LIJST = 30;
/** Zoveel berichten gaan maximaal mee naar het model en de opslag. */
export const MAX_BERICHTEN = 40;
const MAX_BERICHT = 8000;
const MAX_TITEL = 80;

/**
 * Wat voor stap het is: een pagina van PSV Tools, een externe bron (een
 * MCP-server, rechtstreeks van een leverancier), een vaardigheid uit Beheer of
 * een actie (zoals een stuk maken of advertenties tonen).
 */
export type StapSoort = "pagina" | "extern" | "vaardigheid" | "actie";

/** Eén veld van de invoer in gewone taal, zoals "Periode van: 1 okt 2026". */
export interface StapVeld {
  naam: string;
  waarde: string;
}

/**
 * Eén tool-aanroep van de assistent, zoals de chat hem onder het antwoord toont.
 * Alles na `melding` is later bijgekomen: oudere gesprekken hebben het niet.
 */
export interface GesprekStap {
  /** Het label van de tool, zoals "Google Analytics · Rapport". */
  label: string;
  /** De invoer als compacte JSON, afgekapt. */
  invoer: string;
  ok: boolean;
  /** Bij een fout: de melding die het model kreeg, afgekapt. */
  melding?: string;
  /** Het id van de aanroep, zodat de chat een lopende stap kan bijwerken. */
  id?: string;
  soort?: StapSoort;
  /** Waar het vandaan komt, zoals "Google Analytics" of de naam van de vaardigheid. */
  bron?: string;
  /** Wat er gebeurde, zoals "Rapport". */
  wat?: string;
  /** De invoer in gewone taal. */
  velden?: StapVeld[];
  /** Wat het opleverde, zonder de inhoud zelf: "142 rijen", "Niets gevonden". */
  uitkomst?: string;
  /** De ronde (vanaf 1): stappen in dezelfde ronde liepen tegelijk. */
  ronde?: number;
  /** Hoe lang de aanroep duurde. */
  ms?: number;
  /** Bij de eerste stap van een ronde: wat het model zei dat het ging doen. */
  waarom?: string;
  /** Alleen tijdens het antwoord: de aanroep loopt nog. Wordt niet bewaard. */
  bezig?: boolean;
}

export interface GesprekBericht {
  role: "user" | "assistant";
  content: string;
  /** Alleen bij de assistent van PSV Tools: de namen van de geraadpleegde tools. */
  bronnen?: string[];
  /** Alleen bij de assistent van PSV Tools: welke tools met welke invoer zijn aangeroepen. */
  stappen?: GesprekStap[];
  /** Alleen bij de assistent van PSV Tools: de vaardigheden die bij elke vraag gelden ("moet"), op naam. */
  vaardigheden?: string[];
  /** Alleen bij de assistent van PSV Tools: de advertenties die als kaart onder het antwoord staan. */
  creatives?: AssistentCreative[];
}

export interface Gesprek {
  id: string;
  titel: string;
  /** De titel is door het model gemaakt (en niet de eerste vraag); dan niet opnieuw maken. */
  titelGemaakt?: boolean;
  berichten: GesprekBericht[];
  createdAt: string;
  updatedAt: string;
}

export type GesprekSamenvatting = Pick<Gesprek, "id" | "titel" | "updatedAt">;

function mapVoor(prefix: string, email: string): string {
  const hash = createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
  return `${prefix}${hash}/`;
}

export function nieuwGesprekId(): string {
  return randomBytes(16).toString("hex");
}

export function isGesprekId(id: unknown): id is string {
  return typeof id === "string" && ID_RE.test(id);
}

export function titelVan(vraag: string): string {
  const schoon = vraag.replace(/\s+/g, " ").trim();
  return schoon.length > MAX_TITEL ? `${schoon.slice(0, MAX_TITEL - 1)}…` : schoon;
}

/**
 * Leest de berichten uit een request. Houdt de laatste MAX_BERICHTEN, begint
 * altijd met een vraag en eindigt met een vraag; geeft null bij iets onbruikbaars.
 */
export function parseBerichten(body: unknown): GesprekBericht[] | null {
  if (!Array.isArray(body)) return null;
  const berichten: GesprekBericht[] = [];
  for (const b of body) {
    if (!b || typeof b !== "object") return null;
    const { role, content } = b as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const tekst = content.trim().slice(0, MAX_BERICHT);
    if (tekst) berichten.push({ role, content: tekst });
  }
  const recent = berichten.slice(-MAX_BERICHTEN);
  while (recent.length > 0 && recent[0].role !== "user") recent.shift();
  if (recent.length === 0 || recent[recent.length - 1].role !== "user") return null;
  return recent;
}

async function readJson<T>(pathname: string): Promise<T | null> {
  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * De opslag van gesprekken onder één map. De kennisbank-chat en de assistent
 * bewaren hun gesprekken op dezelfde manier, elk onder een eigen map.
 */
export function gesprekkenOpslag(prefix: string) {
  const pathFor = (email: string, id: string) => `${mapVoor(prefix, email)}${id}.json`;

  async function saveGesprek(email: string, gesprek: Gesprek): Promise<void> {
    await put(pathFor(email, gesprek.id), JSON.stringify(gesprek), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
  }

  async function getGesprek(email: string, id: string): Promise<Gesprek | null> {
    if (!ID_RE.test(id)) return null;
    const parsed = await readJson<Gesprek>(pathFor(email, id));
    if (!parsed || typeof parsed !== "object" || parsed.id !== id) return null;
    return parsed;
  }

  async function listGesprekken(email: string): Promise<GesprekSamenvatting[]> {
    const map = mapVoor(prefix, email);
    const { blobs } = await list({ prefix: map });
    const ids = blobs
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
      .map((b) => b.pathname.slice(map.length).replace(/\.json$/, ""))
      .filter((id) => ID_RE.test(id))
      .slice(0, MAX_IN_LIJST);

    const results = await Promise.all(ids.map((id) => getGesprek(email, id)));
    return results
      .filter((g): g is Gesprek => g !== null)
      .map(({ id, titel, updatedAt }) => ({ id, titel, updatedAt }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function deleteGesprek(email: string, id: string): Promise<boolean> {
    if (!ID_RE.test(id)) return false;
    await del(pathFor(email, id));
    return true;
  }

  return { saveGesprek, getGesprek, listGesprekken, deleteGesprek };
}

export const { saveGesprek, getGesprek, listGesprekken, deleteGesprek } = gesprekkenOpslag(PREFIX);
