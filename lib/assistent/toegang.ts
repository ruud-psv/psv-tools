/**
 * Welke tools de assistent voor iemand mag gebruiken, en of de invoer van een
 * tool klopt. Puur (geen opslag, geen data), zodat de route en de tests
 * dezelfde regels gebruiken.
 *
 * Elke tool hoort bij een pagina van PSV Tools. Wie die pagina niet mag zien,
 * krijgt de tool niet: de assistent kan dan ook niet bij die data.
 */

import type { StapSoort } from "../kennisbank-gesprekken";

export interface ToolVeld {
  type: "string";
  description: string;
  /** Korte naam voor de zoekstappen onder het antwoord, zoals "Wedstrijd". Standaard de veldnaam. */
  titel?: string;
  /** Alleen waarden die hierop passen worden doorgelaten. */
  pattern?: string;
}

export interface AssistentTool {
  /** Naam voor het model: kleine letters en underscores. */
  name: string;
  /** Wat de chat toont als de tool is gebruikt. */
  label: string;
  /** De pagina waar deze data bij hoort; bepaalt wie de tool krijgt. */
  page: string;
  /** Waar de bron onder het antwoord naartoe linkt, als dat een andere pagina is dan `page`. */
  href?: string;
  description: string;
  velden: Record<string, ToolVeld>;
  verplicht: string[];
  run(invoer: Record<string, string>): Promise<string>;
  /** Wat de uitkomst opleverde, zonder de inhoud: "12 wedstrijden". Standaard telt de chat zelf. */
  vatSamen?(tekst: string, invoer: Record<string, string>): string;
}

/**
 * Een tool zoals de chat hem aan het model geeft en uitvoert: de eigen tools
 * hierboven en de tools van MCP-servers (`lib/mcp/assistent.ts`). Voor beide
 * geldt hetzelfde: de pagina bepaalt wie hem krijgt, de invoer wordt eerst
 * gecontroleerd, en de uitkomst is tekst.
 */
export interface ChatTool {
  name: string;
  label: string;
  page: string;
  /** Waar de bron naartoe linkt; standaard `page`. */
  href?: string;
  description: string;
  inputSchema: { type: "object"; [key: string]: unknown };
  lees(invoer: unknown): { invoer: Record<string, unknown> } | { fout: string };
  run(invoer: Record<string, unknown>): Promise<string>;
  /** Geen databron (zoals de tools voor een stuk): niet onder "Bronnen" tonen. */
  geenBron?: boolean;
  /** Wat voor stap een aanroep is, in de zoekstappen onder het antwoord. */
  soort: StapSoort;
  /** Korte namen van de invoervelden voor de zoekstappen. */
  veldTitels?: Record<string, string>;
  /**
   * Wat een aanroep opleverde, zonder de inhoud zelf ("Pagina Maileon",
   * "12 wedstrijden"): dit wordt bij het gesprek bewaard, dus geen namen of
   * vrije tekst uit de data. Standaard telt de chat de rijen (`lib/assistent/stappen.ts`).
   */
  vatSamen?(tekst: string, invoer: Record<string, unknown>): string;
  /** Wat er gebeurde in plaats van het deel na " · " in het label, zoals de naam van een vaardigheid. */
  stapTitel?(invoer: Record<string, unknown>): string;
}

/**
 * Een fout die het model mag lezen en waarop het de aanroep kan aanpassen,
 * zoals de melding van een MCP-server over een ongeldig veld. Andere fouten
 * krijgt het model niet te zien.
 */
export class ToolFout extends Error {}

export function alsChatTool(tool: AssistentTool): ChatTool {
  const titels = Object.fromEntries(
    Object.entries(tool.velden).flatMap(([naam, veld]) => (veld.titel ? [[naam, veld.titel]] : []))
  );
  const vatSamen = tool.vatSamen;
  return {
    name: tool.name,
    label: tool.label,
    page: tool.page,
    ...(tool.href && { href: tool.href }),
    description: tool.description,
    inputSchema: invoerSchema(tool),
    lees: (invoer) => leesInvoer(tool, invoer),
    // `lees` gaf alleen tekstvelden door (zie `leesInvoer`).
    run: (invoer) => tool.run(invoer as Record<string, string>),
    soort: "pagina",
    ...(Object.keys(titels).length > 0 && { veldTitels: titels }),
    ...(vatSamen && { vatSamen: (tekst: string, invoer: Record<string, unknown>) => vatSamen(tekst, invoer as Record<string, string>) }),
  };
}

export function toolsVoor<T extends Pick<AssistentTool, "page">>(pages: readonly string[], tools: readonly T[]): T[] {
  return tools.filter((tool) => pages.includes(tool.page));
}

/** Het JSON-schema van de invoer, zoals het model het krijgt. */
export function invoerSchema(tool: Pick<AssistentTool, "velden" | "verplicht">) {
  return {
    type: "object" as const,
    properties: Object.fromEntries(
      Object.entries(tool.velden).map(([naam, { type, description }]) => [naam, { type, description }])
    ),
    required: tool.verplicht,
    additionalProperties: false,
  };
}

/**
 * Controleert wat het model als invoer meegaf. Geeft de opgeschoonde velden
 * terug, of een melding die het model kan lezen om het opnieuw te proberen.
 */
export function leesInvoer(
  tool: Pick<AssistentTool, "velden" | "verplicht">,
  invoer: unknown
): { invoer: Record<string, string> } | { fout: string } {
  const bron = invoer && typeof invoer === "object" && !Array.isArray(invoer) ? (invoer as Record<string, unknown>) : {};
  const schoon: Record<string, string> = {};
  for (const [naam, veld] of Object.entries(tool.velden)) {
    const waarde = bron[naam];
    if (waarde === undefined || waarde === null || waarde === "") {
      if (tool.verplicht.includes(naam)) return { fout: `Het veld "${naam}" ontbreekt.` };
      continue;
    }
    if (typeof waarde !== "string") return { fout: `Het veld "${naam}" moet tekst zijn.` };
    const tekst = waarde.trim();
    if (veld.pattern && !new RegExp(veld.pattern).test(tekst)) {
      return { fout: `Het veld "${naam}" heeft een ongeldige waarde: ${veld.description}` };
    }
    schoon[naam] = tekst;
  }
  return { invoer: schoon };
}
