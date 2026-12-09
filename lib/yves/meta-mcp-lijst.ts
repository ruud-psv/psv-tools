import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import type { McpToolAnnotations, McpToolSnapshot } from "@/lib/mcp/config";

import { META_MCP_TOKEN_ENV, META_MCP_URL } from "./meta-mcp";

/**
 * Haalt de tools op die de MCP-server van Meta nu aanbiedt, met het token van
 * de assistent. Alleen voor de testpagina: zo zie je de echte toolnamen voor
 * de allowlist, en of Meta het token van de system user aanneemt.
 *
 * Bewust niet via `lib/mcp/client.ts`: dit token mag beheren in het
 * advertentieaccount en hoort niet bij de MCP-servers van de assistent. Het
 * gaat alleen naar `META_MCP_URL`.
 */

const TIMEOUT_MS = 20_000;
const MAX_PAGINAS = 20;
const MAX_BESCHRIJVING = 1_000;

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

export async function metaMcpTools(): Promise<{ ms: number; tools: McpToolSnapshot[] }> {
  const start = Date.now();
  const transport = new StreamableHTTPClientTransport(new URL(META_MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${metaMcpToken()}` } },
  });
  const client = new Client({ name: "psv-tools", version: "1.0.0" }, { capabilities: {} });
  try {
    await client.connect(transport, { timeout: TIMEOUT_MS });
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
    return { ms: Date.now() - start, tools };
  } finally {
    await client.close().catch(() => {});
  }
}
