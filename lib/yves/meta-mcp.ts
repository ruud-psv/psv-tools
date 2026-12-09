import type Anthropic from "@anthropic-ai/sdk";

import { toolKind, type McpToolSnapshot, type ToolKind } from "@/lib/mcp/config";

/**
 * De Meta Ads MCP-server van Meta zelf (`mcp.facebook.com/ads`), voor de
 * testpagina `/yves/paid-ads`. Claude roept de tools aan via de MCP-connector
 * van de Claude API; PSV Tools bouwt voor het gesprek geen eigen MCP-client,
 * en het token gaat alleen van onze server naar de API.
 *
 * Twee beveiligingslagen (zie `docs/ads-mcp-assistent.md`):
 * 1. Meta: in Business Suite (Integraties > Ads MCP-server) staat per
 *    advertentieaccount wat de MCP-server mag. Voor account PSV alleen
 *    campagnes, advertentiesets en advertenties maken, en die starten uit.
 * 2. Deze allowlist: alleen de tools hieronder gaan aan in het verzoek, de
 *    rest staat uit (`default_config.enabled = false`).
 */

export const META_MCP_URL = "https://mcp.facebook.com/ads";
/** De naam van de server in het verzoek; `mcp_toolset` verwijst ernaar. */
export const META_MCP_SERVER_NAME = "meta-ads";
/** Het token van system user `psv-ads-mcp`; staat in Vercel. */
export const META_MCP_TOKEN_ENV = "META_MCP_TOKEN";
/** Advertentieaccount PSV. Het enige account dat de system user mag zien. */
export const AD_ACCOUNT_ID = "act_1062594023819316";

/**
 * De tools die het model mag gebruiken. Alles wat hier niet staat, staat uit.
 * Alleen rapportage, het activiteitenlogboek en concepten maken (campagne,
 * advertentieset, advertentie), plus de leestools die nodig zijn om een
 * concept goed in te vullen. De namen komen uit "Tools bij Meta" op
 * `/yves/paid-ads` (118 tools, december 2026).
 *
 * Bewust uit, onder meer:
 * - `ads_update_entity`: het model wijzigt nooit een bestaand item. Een
 *   wijziging gaat alleen via de knop "Doorvoeren" bij een aanbeveling; dan
 *   roept PSV Tools hem zelf aan, na het akkoord van een admin
 *   (`lib/yves/meta-mcp-lijst.ts`, `voerDoor`).
 * - `ads_activate_entity` (zet live), `ads_duplicate_entity`,
 *   `ads_boost_ig_post`, nieuwe creatives en uploads, en alles wat catalogi,
 *   pixels, doelgroepen, tests of rechten wijzigt.
 * Zie `docs/ads-mcp-assistent.md`.
 *
 * Een naam die Meta niet kent, geeft bij de API alleen een waarschuwing; de
 * pagina toont hem daarom apart, zodat een tikfout opvalt.
 */
export const META_MCP_ALLOWED_TOOLS: string[] = [
  // Rapportage
  "ads_get_ad_accounts",
  "ads_get_ad_entities",
  "ads_get_field_context",
  "ads_insights_performance_trend",
  "ads_insights_anomaly_signal",
  "ads_insights_performance_vs_peers",
  "ads_insights_industry_benchmark",
  "ads_insights_auction_ranking_benchmarks",
  "ads_insights_advertiser_context",
  "ads_get_errors",
  "ads_get_async_result",
  "ads_get_creatives",
  "ads_get_ad_preview",

  // Activiteitenlogboek
  "ads_account_get_activity_logs",

  // Concepten: Meta maakt ze op PAUSED (of als concept in Ads Manager)
  "ads_create_campaign",
  "ads_create_ad_set",
  "ads_create_ad",

  // Opzoeken om een concept in te vullen (alleen lezen)
  "ads_get_ad_account_pages",
  "ads_get_ig_accounts",
  "ads_get_ad_account_custom_audiences",
  "ads_get_custom_audience",
  "ads_get_datasets",
  "ads_get_customconversions",
];

/** De tools op de allowlist die iets in het account aanmaken: alleen concepten. */
export const META_MCP_SCHRIJF_TOOLS = ["ads_create_campaign", "ads_create_ad_set", "ads_create_ad"];

/** Alleen lezen: voor de analyse, die zelf nooit iets wijzigt. */
export const META_MCP_LEES_TOOLS = META_MCP_ALLOWED_TOOLS.filter((t) => !META_MCP_SCHRIJF_TOOLS.includes(t));

/**
 * Wat een doorgevoerde aanbeveling niet mag wijzigen, in woorden voor het
 * model. De harde regel staat in `leesToolArgumenten` (`lib/yves/analyse.ts`):
 * status alleen naar gepauzeerd, en niets aan doelgroep, creative of
 * publiceren. Meta blokkeert doelgroep en creative ook zelf.
 */
export const DOORVOER_GRENZEN =
  "Status alleen naar PAUSED (gepauzeerd), nooit naar ACTIVE, ARCHIVED of DELETED. Budget mag, in de kleinste eenheid van de valuta (centen; zie currency_offset in ads_get_ad_accounts). Doelgroep (targeting), creative en publiceren niet.";

/** Het `mcp_toolset` voor het verzoek: alles uit, behalve de allowlist. */
export function metaToolset(allowed: readonly string[] = META_MCP_ALLOWED_TOOLS): Anthropic.Beta.BetaMCPToolset {
  return {
    type: "mcp_toolset",
    mcp_server_name: META_MCP_SERVER_NAME,
    default_config: { enabled: false },
    configs: Object.fromEntries(allowed.map((name) => [name, { enabled: true }])),
  };
}

export interface MetaToolRegel {
  name: string;
  title?: string;
  description: string;
  /** Wat de tool over zichzelf zegt (MCP-annotaties). */
  soort: ToolKind;
  toegestaan: boolean;
}

export interface MetaToolOverzicht {
  tools: MetaToolRegel[];
  /** Namen op de allowlist die Meta niet kent. */
  onbekend: string[];
}

/** Legt de tools die Meta nu aanbiedt naast de allowlist; toegestane tools eerst. */
export function vergelijkTools(
  live: McpToolSnapshot[],
  allowed: readonly string[] = META_MCP_ALLOWED_TOOLS
): MetaToolOverzicht {
  const toegestaan = new Set(allowed);
  const namen = new Set(live.map((t) => t.name));
  const tools = live
    .map((t) => ({
      name: t.name,
      ...(t.title ? { title: t.title } : {}),
      description: t.description,
      soort: toolKind(t),
      toegestaan: toegestaan.has(t.name),
    }))
    .sort((a, b) => Number(b.toegestaan) - Number(a.toegestaan) || a.name.localeCompare(b.name));
  return { tools, onbekend: allowed.filter((name) => !namen.has(name)) };
}

/** Eén regel per tool-aanroep in het gesprek, voor de pagina. */
export interface ToolStap {
  id: string;
  naam: string;
  /** `null` zolang er nog geen resultaat is. */
  fout: boolean | null;
  /** Bij een fout: het begin van de melding van Meta. */
  melding?: string;
}

const MAX_MELDING = 300;

/** De tekst van een `mcp_tool_result`, ingekort; voor een foutmelding op de pagina. */
export function resultaatTekst(content: string | readonly { type: string; text?: string }[]): string {
  const tekst = typeof content === "string" ? content : content.map((b) => b.text ?? "").join(" ");
  const schoon = tekst.replace(/\s+/g, " ").trim();
  return schoon.length > MAX_MELDING ? `${schoon.slice(0, MAX_MELDING)}…` : schoon;
}
