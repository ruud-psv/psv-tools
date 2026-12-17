import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import type { McpToolAnnotations, McpToolSnapshot } from "@/lib/mcp/config";

import { META_MCP_TOKEN_ENV, META_MCP_URL, resultaatTekst } from "./meta-mcp";

/**
 * Rechtstreeks praten met de MCP-server van Meta, met het token van de
 * assistent. Voor de testpagina:
 * - de tools ophalen (de echte namen voor de allowlist, en of Meta het token
 *   aanneemt);
 * - het invoerschema van `ads_update_entity` voor de analyse;
 * - een aanbeveling doorvoeren nadat een admin op "Doorvoeren" klikte
 *   (`ads_update_entity`, ook voor de planning);
 * - een ingeplande advertentie live zetten (`ads_activate_entity`), alleen
 *   vanuit de planning.
 * Dat zijn de enige tools die PSV Tools zelf aanroept.
 *
 * Bewust niet via `lib/mcp/client.ts`: dit token mag beheren in het
 * advertentieaccount en hoort niet bij de MCP-servers van de assistent. Het
 * gaat alleen naar `META_MCP_URL`.
 */

const TIMEOUT_MS = 20_000;
const CALL_TIMEOUT_MS = 60_000;
const MAX_PAGINAS = 20;
const MAX_BESCHRIJVING = 1_000;
/** De tool waarmee PSV Tools zelf (zonder model) wijzigt bij Meta. */
export const DOORVOER_TOOL = "ads_update_entity";
/** De tool waarmee de planning een advertentie live zet; nergens anders. */
export const AANZET_TOOL = "ads_activate_entity";

export class MetaMcpConfigFout extends Error {}

export function metaMcpToken(env: Record<string, string | undefined> = process.env): string {
  const token = env[META_MCP_TOKEN_ENV]?.trim();
  if (!token) throw new MetaMcpConfigFout(`${META_MCP_TOKEN_ENV} is niet gezet.`);
  // Een plakfout zou anders met de volledige waarde in een foutmelding belanden.
  if (/\s/.test(token)) throw new MetaMcpConfigFout(`De waarde van ${META_MCP_TOKEN_ENV} bevat spaties of regeleindes.`);
  return token;
}

function annotaties(raw: unknown): McpToolAnnotations | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const uit: McpToolAnnotations = {};
  if (typeof r.title === "string") uit.title = r.title;
  for (const key of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const) {
    if (typeof r[key] === "boolean") uit[key] = r[key] as boolean;
  }
  return Object.keys(uit).length > 0 ? uit : undefined;
}

/** Eén verbinding voor de duur van `werk`; daarna altijd dicht. */
async function metVerbinding<T>(werk: (client: Client) => Promise<T>): Promise<T> {
  const transport = new StreamableHTTPClientTransport(new URL(META_MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${metaMcpToken()}` } },
  });
  const client = new Client({ name: "psv-tools", version: "1.0.0" }, { capabilities: {} });
  try {
    await client.connect(transport, { timeout: TIMEOUT_MS });
    return await werk(client);
  } finally {
    await client.close().catch(() => {});
  }
}

async function alleTools(client: Client): Promise<McpToolSnapshot[]> {
  const tools: McpToolSnapshot[] = [];
  let cursor: string | undefined;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const res = await client.listTools(cursor ? { cursor } : undefined, { timeout: TIMEOUT_MS });
    for (const tool of res.tools) {
      if (tools.some((t) => t.name === tool.name)) continue;
      const a = annotaties(tool.annotations);
      const title = tool.title ?? a?.title;
      tools.push({
        name: tool.name,
        ...(title ? { title } : {}),
        description: (tool.description ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_BESCHRIJVING),
        inputSchema: tool.inputSchema as Record<string, unknown>,
        ...(a ? { annotations: a } : {}),
      });
    }
    cursor = res.nextCursor;
    if (!cursor) break;
  }
  return tools;
}

export async function metaMcpTools(): Promise<{ ms: number; tools: McpToolSnapshot[] }> {
  const start = Date.now();
  const tools = await metVerbinding(alleTools);
  return { ms: Date.now() - start, tools };
}

const schemaCache = new Map<string, { schema: Record<string, unknown>; at: number }>();
const SCHEMA_CACHE_MS = 60 * 60 * 1000;

/** Het invoerschema van een tool, zoals Meta het nu beschrijft (een uur bewaard). */
async function toolSchema(naam: string): Promise<Record<string, unknown>> {
  const bewaard = schemaCache.get(naam);
  if (bewaard && Date.now() - bewaard.at < SCHEMA_CACHE_MS) return bewaard.schema;
  const tools = await metVerbinding(alleTools);
  const tool = tools.find((t) => t.name === naam);
  if (!tool) throw new Error(`Meta biedt ${naam} niet (meer) aan.`);
  schemaCache.set(naam, { schema: tool.inputSchema, at: Date.now() });
  return tool.inputSchema;
}

/** Het invoerschema van `ads_update_entity`. */
export function doorvoerSchema(): Promise<Record<string, unknown>> {
  return toolSchema(DOORVOER_TOOL);
}

/** Het invoerschema van `ads_activate_entity`. */
export function aanzetSchema(): Promise<Record<string, unknown>> {
  return toolSchema(AANZET_TOOL);
}

async function roepAan(naam: string, args: Record<string, unknown>): Promise<{ gelukt: boolean; melding: string }> {
  return metVerbinding(async (client) => {
    const res = await client.callTool({ name: naam, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS });
    const content = Array.isArray(res.content) ? (res.content as { type: string; text?: string }[]) : [];
    return { gelukt: !res.isError, melding: resultaatTekst(content) };
  });
}

/** Voert een goedgekeurde wijziging uit met `ads_update_entity`. Meta houdt zijn eigen blokkades aan. */
export function voerDoor(args: Record<string, unknown>): Promise<{ gelukt: boolean; melding: string }> {
  return roepAan(DOORVOER_TOOL, args);
}

/**
 * Zet een ingeplande advertentie live met `ads_activate_entity`. Alleen voor
 * de planning, met argumenten uit `aanzetArgumenten` (`lib/yves/planning.ts`).
 */
export function zetLive(args: Record<string, unknown>): Promise<{ gelukt: boolean; melding: string }> {
  return roepAan(AANZET_TOOL, args);
}
