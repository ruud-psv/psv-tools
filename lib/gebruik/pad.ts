import { ADMIN_HREF, pageForPath } from "@/lib/access";
import { betaTools, insightTools, knowledgeTools, makeTools } from "@/lib/tools";

/**
 * Van een pad naar de tool waar het bij hoort. Een nieuwe tool in
 * `lib/tools.ts` wordt zo vanzelf herkend: daar hoeft voor het meten niets bij.
 */

/** Alle tools uit `lib/tools.ts`, met hun naam in de sidebar. */
export const ALLE_TOOLS: { name: string; href: string }[] = [
  ...makeTools,
  ...knowledgeTools,
  ...insightTools,
  ...betaTools,
].map(({ name, href }) => ({ name, href }));

/** Plekken die geen tool zijn maar wel in de cijfers verschijnen. */
const ANDERE_PLEKKEN: Record<string, string> = {
  "/dashboard": "Overzicht",
  "/dashboard/nieuw": "Wat is er nieuw",
  [ADMIN_HREF]: "Beheer",
};

const SOORT_DEELLINK: Record<string, string> = {
  dm: "Deellink DM Performance",
  mail: "Deellink mail",
  rapportage: "Deellink rapportage",
  stadion: "Deellink Ticketing Stadion",
  stuk: "Deellink stuk",
  ticket: "Deellink ticketverkoop",
};

/** Zo ziet een id eruit: een getal, een uuid, of een lange code met cijfers. */
function lijktOpId(segment: string): boolean {
  if (/^\d+$/.test(segment)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return true;
  if (segment.length >= 40) return true;
  return segment.length >= 12 && /\d/.test(segment) && /^[A-Za-z0-9_-]+$/.test(segment);
}

/**
 * Het pad zonder zoekparameters, hash en slash aan het eind, met id's
 * vervangen door `:id`. `null` als het geen geldig pad is.
 */
export function normaliseerPad(invoer: string): string | null {
  if (typeof invoer !== "string" || !invoer.startsWith("/")) return null;
  const kaal = invoer.split(/[?#]/)[0];
  let segmenten: string[];
  try {
    segmenten = kaal.split("/").filter(Boolean).map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (segmenten.length > 8) return null;
  const pad = `/${segmenten.map((s) => (lijktOpId(s) ? ":id" : s)).join("/")}`;
  if (pad.length > 200 || !/^[A-Za-z0-9/:._-]*$/.test(pad)) return null;
  return pad;
}

/**
 * De tool van een (genormaliseerd) pad: de href uit `lib/tools.ts`, of voor
 * pagina's zonder eigen recht de eerste twee segmenten (`/dashboard/nieuw`,
 * `/share/dm`). `/dashboard` zelf is het overzicht.
 */
export function toolVoorPad(pad: string): string {
  const pagina = pageForPath(pad);
  if (pagina) return pagina;
  const segmenten = pad.split("/").filter(Boolean);
  return `/${segmenten.slice(0, 2).join("/")}`;
}

/** De naam van een tool of plek voor in Beheer. */
export function toolNaam(tool: string): string {
  const uitRegister = ALLE_TOOLS.find((t) => t.href === tool)?.name;
  if (uitRegister) return uitRegister;
  if (ANDERE_PLEKKEN[tool]) return ANDERE_PLEKKEN[tool];
  if (tool.startsWith("/share/")) {
    const soort = tool.slice("/share/".length);
    return SOORT_DEELLINK[soort] ?? `Deellink ${soort}`;
  }
  const laatste = tool.split("/").filter(Boolean).pop() ?? tool;
  const woorden = laatste.replace(/-/g, " ");
  return woorden.charAt(0).toUpperCase() + woorden.slice(1);
}

/** Pagina's waar de tracker meet: alles onder `/dashboard`. */
export function isGemetenPagina(pad: string): boolean {
  return pad === "/dashboard" || pad.startsWith("/dashboard/");
}
