/**
 * Koppeling met de Meta Marketing API (Facebook + Instagram).
 *
 * Alles loopt via de Insights-endpoint van het advertentieaccount. Die geeft op
 * elk niveau — campagne, advertentieset, advertentie — dezelfde tellers terug,
 * dus er is één ophaalfunctie met een `level`-parameter.
 *
 * Benodigde environment variabelen:
 *   META_ADS_ACCESS_TOKEN   System user token met `ads_read` op het account.
 *   META_ADS_ACCOUNT_ID     Account-ID, met of zonder `act_`-prefix.
 * Optioneel:
 *   META_ADS_API_VERSION    Graph-versie, standaard v21.0.
 *   META_ADS_CLICK_METRIC   "link" (standaard) telt linkkliks, "all" telt alle
 *                           kliks inclusief reacties en profielbezoeken.
 *
 * Het token gaat als `Authorization`-header mee en nooit in de URL: Graph
 * ondersteunt beide, maar querystrings belanden in logs en foutmeldingen.
 */

import {
  emptyMetrics,
  type PaidAdsAd,
  type PaidAdsAdSet,
  type PaidAdsCampaign,
  type PaidAdsDemographic,
  type PaidMetrics,
  type PaidPhase,
  type PaidTargeting,
} from "@/lib/paid-ads/types";
import {
  resolveAudienceType,
  resolveBusinessUnit,
  resolveCampaignGroup,
  resolveFormat,
  resolveHook,
  resolveObjectiveLabel,
  resolvePhase,
} from "@/lib/paid-ads/mapping";
import { RESULTAAT_DEFINITIES, actieTypes, datumTekst, definitieVoor, zoekConversie } from "@/lib/paid-ads/resultaten";
import {
  assertCleanSecret,
  ConnectorConfigError,
  ConnectorRequestError,
  type ConnectorDailyPoint,
  type ConnectorResult,
  type FetchWindow,
  type PaidConnector,
} from "./types";
import {
  CREATIVE_VELDEN,
  metPostTekst,
  normaliseerCreative,
  postZonderTekst,
  type CreativeDetails,
  type MetaCreativeRaw,
} from "@/lib/meta-ads/creative";

const GRAPH_HOST = "https://graph.facebook.com";
const DEFAULT_API_VERSION = "v21.0";

/**
 * Harde bovengrens op het doorbladeren. Meta levert maximaal `limit` rijen per
 * pagina; zonder deze grens kan een seizoenperiode met veel campagnes een
 * request minutenlang openhouden.
 */
const MAX_PAGES = 25;
const PAGE_SIZE = 500;

/**
 * Grootste periode die Meta in één synchrone aanvraag aankan. Dertig dagen komt
 * betrouwbaar door; negentig geeft een 500 en een heel seizoen een
 * "Service temporarily unavailable". Zie `splitWindow`.
 */
const MAX_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

/** Rijen zoals de Insights-endpoint ze teruggeeft: alle getallen als string. */
interface MetaInsightRow {
  date_start?: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  objective?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  /** Alleen bij de uitsplitsing naar leeftijd en geslacht. */
  age?: string;
  gender?: string;
  actions?: { action_type: string; value: string }[];
  /** Zelfde vorm als `actions`, maar met de waarde in euro's in plaats van aantallen. */
  action_values?: { action_type: string; value: string }[];
}

interface MetaInsightsResponse {
  data?: MetaInsightRow[];
  paging?: { next?: string };
  error?: { message?: string; type?: string; code?: number };
}

/**
 * Welke actietypes als "resultaat" tellen, op volgorde van voorkeur. De eerste
 * die in een rij voorkomt wint — zo telt een aankoopcampagne aankopen en geen
 * losse kliks. Pas deze tabel aan zodra PSV een ander conversietype meet.
 */
const RESULT_ACTIONS: Record<PaidPhase, string[]> = {
  conversie: [
    "purchase",
    "omni_purchase",
    "offsite_conversion.fb_pixel_purchase",
    "onsite_web_purchase",
    "lead",
    "offsite_conversion.fb_pixel_lead",
    "onsite_conversion.lead_grouped",
    "complete_registration",
    "offsite_conversion.fb_pixel_complete_registration",
    "submit_application",
  ],
  verkeer: ["link_click", "landing_page_view"],
  bereik: ["video_view", "post_engagement"],
};

const CAMPAIGN_FIELDS = [
  "campaign_id",
  "campaign_name",
  "objective",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "actions",
  "action_values",
].join(",");

const ADSET_FIELDS = [
  "campaign_id",
  "adset_id",
  "adset_name",
  "objective",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "actions",
  "action_values",
].join(",");

const AD_FIELDS = [
  "campaign_id",
  "adset_id",
  "ad_id",
  "ad_name",
  "objective",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "actions",
  "action_values",
].join(",");

/** Advertentiesets uitgesplitst naar leeftijd en geslacht (via `breakdowns`). */
const DEMOGRAPHIC_FIELDS = [
  "campaign_id",
  "adset_id",
  "objective",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "actions",
  "action_values",
].join(",");

const DAILY_FIELDS = [
  "campaign_id",
  "campaign_name",
  "objective",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "actions",
  "action_values",
].join(",");

/* ------------------------------------------------------------- config -- */

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

interface MetaConfig {
  token: string;
  accountPath: string;
  apiVersion: string;
  useLinkClicks: boolean;
}

function getConfig(): MetaConfig {
  const token = readEnv("META_ADS_ACCESS_TOKEN");
  const accountId = readEnv("META_ADS_ACCOUNT_ID");

  const missing = [
    !token && "META_ADS_ACCESS_TOKEN",
    !accountId && "META_ADS_ACCOUNT_ID",
  ].filter((name): name is string => Boolean(name));

  if (missing.length) {
    throw new ConnectorConfigError(
      `Meta-configuratie ontbreekt: ${missing.join(", ")}. Zet deze als environment variable in Vercel.`
    );
  }

  assertCleanSecret("META_ADS_ACCESS_TOKEN", token!);

  return {
    token: token!,
    // Het account-ID wordt met en zonder prefix aangeleverd; Graph wil `act_`.
    accountPath: accountId!.startsWith("act_") ? accountId! : `act_${accountId}`,
    apiVersion: readEnv("META_ADS_API_VERSION") ?? DEFAULT_API_VERSION,
    useLinkClicks: (readEnv("META_ADS_CLICK_METRIC") ?? "link") !== "all",
  };
}

export function isMetaConfigured(): boolean {
  try {
    getConfig();
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------ ophalen -- */

/** Haalt het token uit een foutmelding voordat die naar de log of het scherm gaat. */
function redact(text: string, token: string): string {
  return token ? text.split(token).join("***") : text;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Knipt een periode in blokken van hoogstens `MAX_WINDOW_DAYS` dagen.
 *
 * Meta weigert een synchrone insights-aanvraag zodra het resultaat te groot
 * wordt: over 90 dagen komt er een 500 terug, over een heel seizoen een
 * "Service temporarily unavailable". Officieel hoort daar een asynchrone
 * rapportage-job bij; dit haalt hetzelfde op met de endpoint die er al is.
 *
 * Die ruil kost verzoeken, en dat is de zwakke plek. Dertig dagen kost er
 * ongeveer zes, negentig dagen vijftien, en een vergevorderd seizoen loopt op
 * richting de veertig. Ze tellen allemaal mee voor hetzelfde app-quotum, dus
 * een paar zware weergaven achter elkaar leveren "Application request limit
 * reached" op — óók voor de korte periodes, die het op zichzelf prima doen.
 *
 * Wie dit structureel wil oplossen bouwt de asynchrone rapportage-API in
 * (aanvragen, pollen, downloaden): dat is één verzoek per rapport in plaats
 * van tientallen, en het is er precies voor gemaakt.
 */
function splitWindow(window: FetchWindow): FetchWindow[] {
  const end = new Date(`${window.to}T00:00:00.000Z`);
  const chunks: FetchWindow[] = [];

  let from = new Date(`${window.from}T00:00:00.000Z`);
  while (from <= end) {
    const to = new Date(
      Math.min(from.getTime() + (MAX_WINDOW_DAYS - 1) * DAY_MS, end.getTime())
    );
    chunks.push({ from: iso(from), to: iso(to) });
    from = new Date(to.getTime() + DAY_MS);
  }
  return chunks;
}

/** Telt twee getallen op die als string binnenkomen. */
function addNumeric(a: string | undefined, b: string | undefined): string {
  return String(num(a) + num(b));
}

function mergeActions(
  a: MetaInsightRow["actions"],
  b: MetaInsightRow["actions"]
): MetaInsightRow["actions"] {
  const byType = new Map<string, number>();
  for (const action of [...(a ?? []), ...(b ?? [])]) {
    byType.set(action.action_type, (byType.get(action.action_type) ?? 0) + num(action.value));
  }
  return [...byType.entries()].map(([action_type, value]) => ({
    action_type,
    value: String(value),
  }));
}

/**
 * Telt de rijen van hetzelfde object uit opeenvolgende blokken bij elkaar op,
 * zodat de rest van de connector niet hoeft te weten dat er geknipt is.
 *
 * `reach` is daarbij een benadering: unieke mensen uit twee periodes zijn niet
 * op te tellen zonder dubbeltelling. Meta levert geen ontdubbeld bereik over
 * een samengesteld venster, en het dashboard telt bereik elders ook al op over
 * campagnes heen — de vertekening is dus niet nieuw, wel groter.
 */
function mergeRows(rows: MetaInsightRow[], perDay: boolean): MetaInsightRow[] {
  const byKey = new Map<string, MetaInsightRow>();

  for (const row of rows) {
    const id = row.ad_id ?? row.adset_id ?? row.campaign_id ?? "";
    // Bij een uitsplitsing is elke leeftijd/geslacht-combinatie een eigen rij.
    const segment = row.age || row.gender ? `|${row.age ?? ""}|${row.gender ?? ""}` : "";
    const key = (perDay ? `${id}|${row.date_start ?? ""}` : id) + segment;

    const found = byKey.get(key);
    if (!found) {
      byKey.set(key, { ...row });
      continue;
    }

    found.spend = addNumeric(found.spend, row.spend);
    found.impressions = addNumeric(found.impressions, row.impressions);
    found.reach = addNumeric(found.reach, row.reach);
    found.clicks = addNumeric(found.clicks, row.clicks);
    found.inline_link_clicks = addNumeric(found.inline_link_clicks, row.inline_link_clicks);
    found.actions = mergeActions(found.actions, row.actions);
    found.action_values = mergeActions(found.action_values, row.action_values);
  }

  return [...byKey.values()];
}

/**
 * Hoeveel blokken er tegelijk mogen lopen.
 *
 * Alles tegelijk afvuren levert "Service temporarily unavailable" op: Meta
 * knijpt af zodra er te veel zware aanvragen naast elkaar staan. Alles achter
 * elkaar zetten kost dan weer meer tijd dan de route mag draaien. Twee tegelijk
 * komt er doorheen zonder het tijdslot op te souperen.
 */
const CHUNK_CONCURRENCY = 2;

/**
 * Haalt één Insights-query op over de volledige periode. Lange periodes gaan
 * in blokken, die in kleine groepjes lopen en daarna worden samengeteld.
 */
async function fetchInsights(
  config: MetaConfig,
  level: "account" | "campaign" | "adset" | "ad",
  fields: string,
  window: FetchWindow,
  options: { timeIncrement?: number; breakdowns?: string; signal?: AbortSignal } = {}
): Promise<MetaInsightRow[]> {
  const chunks = splitWindow(window);
  if (chunks.length === 1) {
    return fetchWindowOrSplit(config, level, fields, window, options);
  }

  const rows: MetaInsightRow[] = [];
  for (let i = 0; i < chunks.length; i += CHUNK_CONCURRENCY) {
    const group = await Promise.all(
      chunks
        .slice(i, i + CHUNK_CONCURRENCY)
        .map((chunk) => fetchWindowOrSplit(config, level, fields, chunk, options))
    );
    rows.push(...group.flat());
  }

  return mergeRows(rows, Boolean(options.timeIncrement));
}

/** Zo vaak mag een blok gehalveerd worden: dertig dagen wordt hooguit vier. */
const MAX_SPLITS = 3;
const RETRY_DELAY_MS = 1_000;

/**
 * Een 500 van Meta ("An unknown error occurred", "Service temporarily
 * unavailable") is meestal tijdelijk of een te zwaar antwoord. Fouten in de
 * aanvraag zelf (4xx) worden niet beter van nog een poging.
 */
function isServerError(error: unknown): boolean {
  return error instanceof ConnectorRequestError && error.status >= 500;
}

/**
 * Eén blok Insights, met een vangnet voor een 500 van Meta: het blok wordt
 * gehalveerd en elke helft apart gevraagd, tot een blok van één dag. Die
 * krijgt nog één poging na een korte pauze; mislukt dat ook, dan de fout.
 */
async function fetchWindowOrSplit(
  config: MetaConfig,
  level: "account" | "campaign" | "adset" | "ad",
  fields: string,
  window: FetchWindow,
  options: { timeIncrement?: number; breakdowns?: string; signal?: AbortSignal },
  splits = 0
): Promise<MetaInsightRow[]> {
  try {
    return await fetchWindow(config, level, fields, window, options);
  } catch (error) {
    if (!isServerError(error) || options.signal?.aborted) throw error;

    const from = new Date(`${window.from}T00:00:00.000Z`);
    const to = new Date(`${window.to}T00:00:00.000Z`);
    const days = Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;

    if (days < 2 || splits >= MAX_SPLITS) {
      console.warn(`[paid-ads] meta ${level} ${window.from}–${window.to}: 500, nog één poging`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      return fetchWindow(config, level, fields, window, options);
    }

    console.warn(`[paid-ads] meta ${level} ${window.from}–${window.to}: 500, in tweeën opnieuw`);
    const middle = new Date(from.getTime() + (Math.floor(days / 2) - 1) * DAY_MS);
    const halves: FetchWindow[] = [
      { from: window.from, to: iso(middle) },
      { from: iso(new Date(middle.getTime() + DAY_MS)), to: window.to },
    ];
    const rows: MetaInsightRow[] = [];
    for (const half of halves) {
      rows.push(...(await fetchWindowOrSplit(config, level, fields, half, options, splits + 1)));
    }
    return mergeRows(rows, Boolean(options.timeIncrement));
  }
}

/**
 * Doorloopt alle pagina's van één Insights-query. Meta geeft de volgende
 * pagina als volledige URL terug; die bevat het token niet meer, dus de header
 * gaat elke keer opnieuw mee.
 */
async function fetchWindow(
  config: MetaConfig,
  level: "account" | "campaign" | "adset" | "ad",
  fields: string,
  window: FetchWindow,
  options: { timeIncrement?: number; breakdowns?: string; signal?: AbortSignal } = {}
): Promise<MetaInsightRow[]> {
  const url = new URL(`${GRAPH_HOST}/${config.apiVersion}/${config.accountPath}/insights`);
  url.searchParams.set("level", level);
  url.searchParams.set("fields", fields);
  url.searchParams.set("time_range", JSON.stringify({ since: window.from, until: window.to }));
  url.searchParams.set("limit", String(PAGE_SIZE));
  // Zonder deze vlag rapporteert Meta op het attributievenster van de API in
  // plaats van dat van het account — dan wijken de cijfers af van Ads Manager.
  url.searchParams.set("use_unified_attribution_setting", "true");
  if (options.timeIncrement) url.searchParams.set("time_increment", String(options.timeIncrement));
  if (options.breakdowns) url.searchParams.set("breakdowns", options.breakdowns);

  const rows: MetaInsightRow[] = [];
  let next: string | undefined = url.toString();
  let page = 0;

  while (next && page < MAX_PAGES) {
    const res: Response = await fetch(next, {
      headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json" },
      cache: "no-store",
      signal: options.signal,
    });

    const text = await res.text();
    let body: MetaInsightsResponse;
    try {
      body = JSON.parse(text) as MetaInsightsResponse;
    } catch {
      throw new ConnectorRequestError(
        `Meta gaf een onleesbaar antwoord (${res.status}).`,
        res.status,
        redact(text.slice(0, 300), config.token)
      );
    }

    if (!res.ok || body.error) {
      const detail = body.error?.message ?? text.slice(0, 300);
      // Het account-ID staat er bewust bij: (#200) zegt niet wélk account
      // geweigerd werd, en dat is precies wat je wil weten als de koppeling
      // naar het verkeerde account wijst. Account-ID's zijn niet geheim.
      throw new ConnectorRequestError(
        `Meta Marketing API (${config.accountPath}) — ${res.status} ${res.statusText}: ${redact(detail, config.token)}`,
        res.status,
        redact(detail, config.token)
      );
    }

    rows.push(...(body.data ?? []));
    next = body.paging?.next;
    page += 1;
  }

  return rows;
}

/* -------------------------------------------------------------- parsen -- */

function num(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Telt alle acties van één type bij elkaar op. */
function actionValue(row: MetaInsightRow, actionType: string): number {
  return (row.actions ?? [])
    .filter((a) => a.action_type === actionType)
    .reduce((sum, a) => sum + num(a.value), 0);
}

/**
 * Zoekt het eerste actietype uit de prioriteitslijst dat in de rij voorkomt.
 * Geeft ook het gevonden type terug: dat bepaalt of een campagne als aankopen,
 * leads of registraties wordt gelabeld.
 */
function pickResult(row: MetaInsightRow, phase: PaidPhase): { value: number; actionType: string | null } {
  for (const actionType of RESULT_ACTIONS[phase]) {
    const value = actionValue(row, actionType);
    if (value > 0) return { value, actionType };
  }
  return { value: 0, actionType: null };
}

/**
 * Actietypes waarvan de waarde als omzet telt, op volgorde van voorkeur. Ze
 * overlappen (`omni_purchase` bevat de pixelaankopen al), dus alleen het eerste
 * type dat voorkomt telt — anders wordt dezelfde verkoop dubbel geteld.
 */
const REVENUE_ACTIONS = [
  "omni_purchase",
  "purchase",
  "offsite_conversion.fb_pixel_purchase",
  "onsite_web_purchase",
];

function revenueFrom(row: MetaInsightRow): number {
  for (const actionType of REVENUE_ACTIONS) {
    const value = (row.action_values ?? [])
      .filter((a) => a.action_type === actionType)
      .reduce((sum, a) => sum + num(a.value), 0);
    if (value > 0) return value;
  }
  return 0;
}

/**
 * Het resultaat van een rij. Met `eigenResultaat` telt alleen dat actietype
 * (zoals een aangepaste conversie), anders de standaardtabel per fase.
 */
function resultFrom(row: MetaInsightRow, phase: PaidPhase, eigenResultaat?: string[] | null): number {
  if (!eigenResultaat?.length) return pickResult(row, phase).value;
  for (const actionType of eigenResultaat) {
    const value = actionValue(row, actionType);
    if (value > 0) return value;
  }
  return 0;
}

function metricsFrom(config: MetaConfig, row: MetaInsightRow, phase: PaidPhase, eigenResultaat?: string[] | null): PaidMetrics {
  // In "link"-modus telt uitsluitend `inline_link_clicks`. Nul linkkliks is een
  // echte nul: terugvallen op `clicks` zou bij een bereikcampagne de reacties en
  // profielbezoeken meetellen, en die rij dus op een andere noemer zetten dan de
  // rest — met een CTR en CVR die niet meer vergelijkbaar zijn.
  const clicks = config.useLinkClicks ? num(row.inline_link_clicks) : num(row.clicks);

  return {
    spend: num(row.spend),
    impressions: num(row.impressions),
    reach: num(row.reach),
    clicks,
    results: resultFrom(row, phase, eigenResultaat),
    revenue: revenueFrom(row),
  };
}

/** Rijen zonder besteding én zonder vertoningen zeggen niets en vervuilen de tabellen. */
function hasVolume(metrics: PaidMetrics): boolean {
  return metrics.spend > 0 || metrics.impressions > 0;
}

function addMetrics(target: PaidMetrics, source: PaidMetrics): void {
  target.spend += source.spend;
  target.impressions += source.impressions;
  target.reach += source.reach;
  target.clicks += source.clicks;
  target.results += source.results;
  target.revenue += source.revenue;
}

/* ---------------------------------------------------------- connector -- */

/** Wat we van een campagne onthouden om adsets en ads te kunnen indelen. */
export interface CampaignContext {
  phase: PaidPhase;
  businessUnit: string;
  campaignGroup: string | null;
  name: string;
}

/** Fase, exploitatie en groep van elke campagnerij, ook zonder volume. */
function toContext(campaignRows: MetaInsightRow[]): Map<string, CampaignContext> {
  const context = new Map<string, CampaignContext>();
  for (const row of campaignRows) {
    const id = row.campaign_id;
    if (!id) continue;
    const name = row.campaign_name ?? id;
    context.set(id, {
      phase: resolvePhase(name, row.objective ?? ""),
      businessUnit: resolveBusinessUnit(name),
      campaignGroup: resolveCampaignGroup(name),
      name,
    });
  }
  return context;
}

/** Campagnerijen naar campagnes, plus de context per campagne-id. */
function toCampaigns(
  config: MetaConfig,
  campaignRows: MetaInsightRow[],
  resultaatVoor?: ResultaatVoor
): { campaigns: PaidAdsCampaign[]; context: Map<string, CampaignContext> } {
  const context = toContext(campaignRows);
  const campaigns: PaidAdsCampaign[] = [];

  for (const row of campaignRows) {
    const id = row.campaign_id;
    const ctx = id ? context.get(id) : undefined;
    if (!id || !ctx) continue;

    const metrics = metricsFrom(config, row, ctx.phase, resultaatVoor?.(ctx));
    if (!hasVolume(metrics)) continue;

    campaigns.push({
      id,
      name: ctx.name,
      platform: "meta",
      phase: ctx.phase,
      businessUnit: ctx.businessUnit,
      // De doelstelling blijft die van Meta (Aankopen, Leads), ook met een eigen resultaat.
      objective: resolveObjectiveLabel(row.objective ?? "", pickResult(row, ctx.phase).actionType),
      campaignGroup: ctx.campaignGroup,
      metrics,
    });
  }

  return { campaigns, context };
}

/* ---------------------------------------------------- eigen resultaten -- */

/** Per campagne een eigen resultaat (actietypes), of `null` voor de standaard. */
export type ResultaatVoor = (campagne: CampaignContext) => string[] | null;

/** Hoe een eigen resultaat in een periode geteld is. */
export interface EigenResultaatStatus {
  /** `true`: alleen de aangepaste conversie. `false`: elke gebeurtenis van dat type, dus breder. */
  precies: boolean;
  /** JJJJ-MM-DD waarop de aangepaste conversie is aangemaakt, als hij gevonden is en Meta dat meegeeft. */
  sinds: string | null;
}

/** De eigen resultaten (`lib/paid-ads/resultaten.ts`) voor een set campagnes in één periode. */
export interface EigenResultaten {
  resultaatVoor: ResultaatVoor;
  /** Per definitie die bij deze campagnes hoort, op naam. */
  status: Map<string, EigenResultaatStatus>;
  /** Waarom de aangepaste conversies niet op te halen waren, of `null`. */
  fout: string | null;
}

const GEEN_EIGEN_RESULTATEN: EigenResultaten = { resultaatVoor: () => null, status: new Map(), fout: null };

/** De dag uit Meta's tijdstip ("2026-12-16T10:15:00+0100"), of `null`. */
function aanmaakDag(creationTime: string | undefined): string | null {
  return /^(\d{4}-\d{2}-\d{2})/.exec(creationTime ?? "")?.[1] ?? null;
}

/** De aangepaste conversies veranderen zelden: een uur onthouden, een mislukte poging vijf minuten. */
const CONVERSIES_TTL_MS = 60 * 60 * 1000;
const CONVERSIES_FOUT_TTL_MS = 5 * 60 * 1000;
const CONVERSIES_TIMEOUT_MS = 10_000;

type ConversiesOfFout = { lijst: MetaAangepasteConversie[]; fout: string | null };
let conversiesCache: { accountPath: string; verloopt: number; waarde: Promise<ConversiesOfFout> } | null = null;

/** Alleen voor tests: vergeet de onthouden aangepaste conversies. */
export function vergeetAangepasteConversies(): void {
  conversiesCache = null;
}

function aangepasteConversies(config: MetaConfig): Promise<ConversiesOfFout> {
  const nu = Date.now();
  if (conversiesCache && conversiesCache.accountPath === config.accountPath && conversiesCache.verloopt > nu) {
    return conversiesCache.waarde;
  }
  const waarde: Promise<ConversiesOfFout> = haalAangepasteConversies(config, AbortSignal.timeout(CONVERSIES_TIMEOUT_MS))
    .then((lijst) => ({ lijst, fout: null }))
    .catch((error: unknown) => {
      console.error("[paid-ads] meta aangepaste conversies niet opgehaald", error);
      if (conversiesCache?.waarde === waarde) conversiesCache.verloopt = Date.now() + CONVERSIES_FOUT_TTL_MS;
      return { lijst: [], fout: error instanceof Error ? error.message : String(error) };
    });
  conversiesCache = { accountPath: config.accountPath, verloopt: nu + CONVERSIES_TTL_MS, waarde };
  return waarde;
}

/**
 * Welke eigen resultaten gelden voor deze campagnes in deze periode. Alleen
 * als er een campagne bij een definitie hoort, worden de aangepaste conversies
 * van het account opgehaald.
 *
 * Een aangepaste conversie telt vermoedelijk pas vanaf het moment dat hij in
 * Meta is aangemaakt. Begint de periode op of vóór die dag, dan telt daarom de
 * bredere gebeurtenis (elke InitiateCheckout): anders lijken er in die periode
 * te weinig resultaten en is de CPA te hoog.
 */
async function eigenResultaten(
  config: MetaConfig,
  context: Map<string, CampaignContext>,
  window: FetchWindow
): Promise<EigenResultaten> {
  const definities = RESULTAAT_DEFINITIES.filter((d) =>
    [...context.values()].some((ctx) => definitieVoor(ctx.businessUnit, ctx.phase, [d]))
  );
  if (!definities.length) return GEEN_EIGEN_RESULTATEN;

  const { lijst, fout } = await aangepasteConversies(config);
  const acties = new Map<string, string[]>();
  const status = new Map<string, EigenResultaatStatus>();
  for (const d of definities) {
    const conversie = zoekConversie(lijst, d.naam);
    const sinds = conversie ? aanmaakDag(conversie.creation_time) : null;
    const bruikbaar = conversie !== null && (sinds === null || window.from > sinds);
    const { acties: types, precies } = actieTypes(d, bruikbaar ? conversie.id : null);
    acties.set(d.naam, types);
    status.set(d.naam, { precies, sinds });
  }
  return {
    resultaatVoor: (ctx) => {
      const d = definitieVoor(ctx.businessUnit, ctx.phase, definities);
      return d ? (acties.get(d.naam) ?? null) : null;
    },
    status,
    fout,
  };
}

/** De waarschuwing voor het dashboard als een eigen resultaat breder geteld is. */
function eigenResultaatWaarschuwingen(eigen: EigenResultaten): Warning[] {
  const warnings: Warning[] = [];
  for (const [naam, { precies, sinds }] of eigen.status) {
    if (precies) continue;
    const d = RESULTAAT_DEFINITIES.find((def) => def.naam === naam);
    if (!d) continue;
    const campagnes = `${d.fase}campagnes van ${d.exploitatie}`;
    const breder = `elke ${d.gebeurtenis}, ook buiten de regel`;
    const message = eigen.fout
      ? `de lijst kwam niet binnen (${eigen.fout}). Bij ${campagnes} telt nu ${breder}.`
      : sinds
        ? `"${naam}" bestaat pas sinds ${datumTekst(sinds)}. Voor een periode die dan of eerder begint, telt bij ${campagnes} ${breder}.`
        : `"${naam}" staat niet in het account. Bij ${campagnes} telt nu ${breder}.`;
    warnings.push({ part: "resultaat", message });
  }
  return warnings;
}

function toAdSets(
  config: MetaConfig,
  rows: MetaInsightRow[],
  context: Map<string, CampaignContext>,
  resultaatVoor?: ResultaatVoor
): PaidAdsAdSet[] {
  const adSets: PaidAdsAdSet[] = [];
  for (const row of rows) {
    const id = row.adset_id;
    const campaignId = row.campaign_id;
    if (!id || !campaignId) continue;

    const name = row.adset_name ?? id;
    const ctx = context.get(campaignId);
    const phase = ctx?.phase ?? resolvePhase(name, row.objective ?? "");
    const metrics = metricsFrom(config, row, phase, ctx ? resultaatVoor?.(ctx) : null);
    if (!hasVolume(metrics)) continue;

    adSets.push({
      id,
      name,
      campaignId,
      platform: "meta",
      phase,
      audienceType: resolveAudienceType(name),
      targeting: null,
      metrics,
    });
  }
  return adSets;
}

function toAds(
  config: MetaConfig,
  rows: MetaInsightRow[],
  context: Map<string, CampaignContext>,
  resultaatVoor?: ResultaatVoor
): PaidAdsAd[] {
  const ads: PaidAdsAd[] = [];
  for (const row of rows) {
    const id = row.ad_id;
    const adSetId = row.adset_id;
    const campaignId = row.campaign_id;
    if (!id || !adSetId || !campaignId) continue;

    const name = row.ad_name ?? id;
    const ctx = context.get(campaignId);
    const phase = ctx?.phase ?? resolvePhase(name, row.objective ?? "");
    const metrics = metricsFrom(config, row, phase, ctx ? resultaatVoor?.(ctx) : null);
    if (!hasVolume(metrics)) continue;

    // `video_view` is de 3-secondenweergave uit de actions-lijst; bij een
    // statische advertentie komt het type niet voor en blijft het veld leeg.
    const videoViews = actionValue(row, "video_view");

    ads.push({
      id,
      name,
      adSetId,
      campaignId,
      platform: "meta",
      phase,
      format: resolveFormat(name),
      hook: resolveHook(name),
      videoViews3s: videoViews > 0 ? videoViews : null,
      // Via de eigen route: die haalt de afbeelding pas op als hij in beeld
      // komt, met een verse URL — die van Meta verlopen na een paar uur.
      thumbnailUrl: `/api/paid-ads/meta/${encodeURIComponent(id)}/image`,
      active: null,
      metrics,
    });
  }
  return ads;
}

async function fetchAll(window: FetchWindow, signal?: AbortSignal): Promise<ConnectorResult> {
  const config = getConfig();

  // De campagnes eerst: hun fase en exploitatie gelden ook voor de onderliggende
  // advertentiesets en advertenties.
  const campaignRows = await fetchInsights(config, "campaign", CAMPAIGN_FIELDS, window, { signal });

  // Advertentiesets, advertenties, de dagreeks en de eigen resultaten zijn
  // onafhankelijk van elkaar.
  const [eigen, adSetRows, adRows, dailyRows] = await Promise.all([
    eigenResultaten(config, toContext(campaignRows), window),
    fetchInsights(config, "adset", ADSET_FIELDS, window, { signal }),
    fetchInsights(config, "ad", AD_FIELDS, window, { signal }),
    fetchInsights(config, "campaign", DAILY_FIELDS, window, { timeIncrement: 1, signal }),
  ]);
  const { resultaatVoor } = eigen;

  const { campaigns, context } = toCampaigns(config, campaignRows, resultaatVoor);
  const adSets = toAdSets(config, adSetRows, context, resultaatVoor);
  const ads = toAds(config, adRows, context, resultaatVoor);

  // De dagreeks komt per campagne binnen, zodat elke rij met de fase van zijn
  // eigen campagne geteld wordt en het dashboard de grafieken kan filteren.
  const byDay = new Map<string, ConnectorDailyPoint>();
  for (const row of dailyRows) {
    const date = row.date_start;
    const campaignId = row.campaign_id;
    if (!date || !campaignId) continue;

    const ctx = context.get(campaignId);
    const phase = ctx?.phase ?? resolvePhase(row.campaign_name ?? "", row.objective ?? "");

    const key = `${date}|${campaignId}`;
    const point = byDay.get(key) ?? { date, campaignId, metrics: emptyMetrics() };
    addMetrics(point.metrics, metricsFrom(config, row, phase, ctx ? resultaatVoor(ctx) : null));
    byDay.set(key, point);
  }

  const daily = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));

  // De extra's pas na de kerncijfers: Meta knijpt af bij te veel zware
  // aanvragen tegelijk. Elk mag mislukken zonder de rest mee te nemen — dan
  // ontbreekt alleen die laag in het dashboard, met de reden erbij.
  const warnings: Warning[] = eigenResultaatWaarschuwingen(eigen);
  const softFail =
    <T>(part: Warning["part"], fallback: T) =>
    (error: unknown): T => {
      console.error(`[paid-ads] meta ${part} niet opgehaald`, error);
      warnings.push({ part, message: failureMessage(error, signal) });
      return fallback;
    };
  const partial =
    (part: Warning["part"], total: number) =>
    <T>(result: NodeResult<T>): Map<string, T> => {
      if (result.error) {
        console.error(`[paid-ads] meta ${part} deels niet opgehaald`, result.error);
        warnings.push({
          part,
          message: `${result.failed} van ${total} niet opgehaald — ${failureMessage(result.error, signal)}`,
        });
      }
      return result.nodes;
    };

  const [demographicRows, targetings, statuses] = await Promise.all([
    fetchInsights(config, "adset", DEMOGRAPHIC_FIELDS, window, { breakdowns: "age,gender", signal }).catch(
      softFail("demographics", [] as MetaInsightRow[])
    ),
    fetchFromAccount<{ targeting?: MetaTargeting }>(config, "adsets", adSets.map((s) => s.id), "targeting", signal)
      .then(partial("targeting", adSets.length))
      .catch(softFail("targeting", new Map<string, { targeting?: MetaTargeting }>())),
    fetchFromAccount<MetaAdStatus>(config, "ads", ads.map((a) => a.id), "status,effective_status", signal)
      .then((result) => ({ nodes: partial("status", ads.length)(result), error: result.error }))
      .catch((error: unknown) => ({ nodes: softFail("status", null)(error), error })),
  ]);

  for (const ad of ads) {
    ad.active = adIsActive(ad.id, statuses);
  }

  for (const adSet of adSets) {
    const targeting = targetings.get(adSet.id)?.targeting;
    adSet.targeting = targeting ? summarizeTargeting(targeting) : null;
  }

  const demographics: PaidAdsDemographic[] = [];
  for (const row of demographicRows) {
    const campaignId = row.campaign_id;
    const adSetId = row.adset_id;
    if (!campaignId || !adSetId || !row.age) continue;
    const ctx = context.get(campaignId);
    const phase = ctx?.phase ?? resolvePhase("", row.objective ?? "");
    const metrics = metricsFrom(config, row, phase, ctx ? resultaatVoor(ctx) : null);
    if (!hasVolume(metrics)) continue;
    demographics.push({
      platform: "meta",
      campaignId,
      adSetId,
      age: row.age,
      gender: row.gender === "female" || row.gender === "male" ? row.gender : "unknown",
      metrics,
    });
  }

  return { campaigns, adSets, ads, daily, demographics, warnings };
}

type Warning = NonNullable<ConnectorResult["warnings"]>[number];

interface MetaAdStatus {
  /** De schakelaar van de advertentie zelf: ACTIVE, PAUSED, ARCHIVED, DELETED. */
  status?: string;
  /** Wat er werkelijk draait, inclusief een uitgezette set of campagne. */
  effective_status?: string;
}

/**
 * Staat de advertentie aan: zelf aan, en niet stilgelegd via set of campagne
 * (ADSET_PAUSED, CAMPAIGN_PAUSED). Een advertentie die niet in de lijst van
 * het account staat, is gearchiveerd of verwijderd — tenzij er een blok
 * mislukte; dan is het onbekend.
 */
function adIsActive(
  id: string,
  statuses: { nodes: Map<string, MetaAdStatus> | null; error: unknown }
): boolean | null {
  if (!statuses.nodes) return null;
  const found = statuses.nodes.get(id);
  if (!found) return statuses.error ? null : false;
  if (found.status !== "ACTIVE") return false;
  return !/PAUSED|ARCHIVED|DELETED/.test(found.effective_status ?? "");
}

/** De reden dat een extra laag ontbreekt, zoals het dashboard hem toont. */
function failureMessage(error: unknown, signal?: AbortSignal): string {
  if (signal?.aborted) return "de tijdslimiet van het dashboard was bereikt.";
  return error instanceof Error ? error.message : String(error);
}

/* ------------------------------------------------------- creatives -- */

/** Alleen bestanden van Meta zelf (fbcdn of facebook.com) ophalen of doorgeven. */
export function isMetaCdnUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === "https:" &&
      (hostname.endsWith(".fbcdn.net") || hostname === "facebook.com" || hostname.endsWith(".facebook.com"))
    );
  } catch {
    return false;
  }
}

/** Graph-ID's zijn cijfers; alles anders hoort niet in een URL-pad naar Meta. */
export function isMetaId(value: string): boolean {
  return /^\d{1,30}$/.test(value);
}

async function graphGet<T>(
  config: MetaConfig,
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<T> {
  const url = new URL(`${GRAPH_HOST}/${config.apiVersion}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json" },
    cache: "no-store",
    signal,
  });
  const text = await res.text();
  let body: (T & { error?: { message?: string } }) | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Valt hieronder door naar de foutmelding.
  }
  if (!res.ok || !body || body.error) {
    throw new ConnectorRequestError(
      `Meta Graph API — ${res.status}: ${redact(body?.error?.message ?? text.slice(0, 300), config.token)}`,
      res.status,
      redact(text.slice(0, 300), config.token)
    );
  }
  return body;
}

/** Breedte van de voorbeeldafbeelding; standaard levert Meta maar 64 px. */
const THUMBNAIL_SIZE = 600;

type CreativeNode = { creative?: { thumbnail_url?: string; image_url?: string } };

/**
 * De afbeeldings-URL's van één advertentie, beste eerst: de thumbnail op
 * galerijformaat (werkt ook voor video en carrousel), dan de volledige
 * afbeelding. Weigert Graph de maatparameters, dan de standaardthumbnail.
 */
export async function fetchMetaCreativeImageUrls(adId: string): Promise<string[]> {
  const config = getConfig();
  let node: CreativeNode;
  try {
    node = await graphGet<CreativeNode>(config, adId, {
      fields: `creative.thumbnail_width(${THUMBNAIL_SIZE}).thumbnail_height(${THUMBNAIL_SIZE}){thumbnail_url,image_url}`,
    });
  } catch (error) {
    console.error("[paid-ads] meta thumbnail op groot formaat niet opgehaald", error);
    node = await graphGet<CreativeNode>(config, adId, { fields: "creative{thumbnail_url,image_url}" });
  }
  return [node.creative?.thumbnail_url, node.creative?.image_url].filter(
    (url): url is string => typeof url === "string" && url.startsWith("https://")
  );
}

/** De plaatsingen waarin Meta een voorbeeld van de advertentie kan tonen. */
export const META_PREVIEW_FORMATS = [
  "INSTAGRAM_STANDARD",
  "INSTAGRAM_STORY",
  "MOBILE_FEED_STANDARD",
  "FACEBOOK_STORY_MOBILE",
] as const;

export type MetaPreviewFormat = (typeof META_PREVIEW_FORMATS)[number];

export interface MetaAdPreview {
  src: string;
  width: number;
  height: number;
}

/**
 * Het voorbeeld zoals Meta het in Ads Manager toont: een iframe van Facebook
 * met de advertentie in de gekozen plaatsing. `null` als Meta voor die
 * plaatsing geen voorbeeld heeft.
 */
export async function fetchMetaAdPreview(
  adId: string,
  format: MetaPreviewFormat
): Promise<MetaAdPreview | null> {
  const config = getConfig();
  const body = await graphGet<{ data?: { body?: string }[] }>(config, `${adId}/previews`, {
    ad_format: format,
  });
  const html = body.data?.[0]?.body ?? "";
  const src = /src="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&");
  if (!src || !src.startsWith("https://")) return null;
  const width = Number(/width="(\d+)"/.exec(html)?.[1]);
  const height = Number(/height="(\d+)"/.exec(html)?.[1]);
  return {
    src,
    width: Number.isFinite(width) && width > 0 ? width : 320,
    height: Number.isFinite(height) && height > 0 ? height : 560,
  };
}

export interface MetaVideo {
  /** Tijdelijke URL van het videobestand bij Meta (fbcdn), een paar uur geldig. */
  source: string;
  /** Tijdelijke URL van een stilstaand beeld. */
  picture: string | null;
  /** Lengte in seconden. */
  length: number | null;
}

type VideoNode = { id?: string; source?: string; picture?: string; length?: number };

/**
 * Het videobestand achter video `n` (vanaf 0) van één advertentie. Eerst de
 * video zelf; mag het token die niet lezen (video's van een pagina vragen
 * paginarechten), dan de videobibliotheek van het advertentieaccount, waar
 * `ads_read` genoeg is. `null` als de advertentie geen video `n` heeft of
 * Meta geen bestand geeft.
 *
 * Alleen video's uit de creative van een advertentie in dit account: wie de
 * route aanroept, kan zo geen willekeurige video-ID's opvragen.
 */
export async function fetchMetaVideo(adId: string, n: number): Promise<MetaVideo | null> {
  const config = getConfig();
  const ad = await graphGet<{ creative?: MetaCreativeRaw }>(config, adId, { fields: CREATIVE_VELDEN });
  const video = normaliseerCreative(ad.creative).videoLijst[n];
  if (!video) return null;

  const pogingen: (() => Promise<VideoNode | undefined>)[] = [
    () => graphGet<VideoNode>(config, video.id, { fields: "source,picture,length" }),
    async () => {
      const body = await graphGet<{ data?: VideoNode[] }>(config, `${config.accountPath}/advideos`, {
        fields: "id,source,picture,length",
        filtering: JSON.stringify([{ field: "id", operator: "IN", value: [video.id] }]),
      });
      return body.data?.find((v) => v.id === video.id);
    },
  ];
  for (const poging of pogingen) {
    try {
      const node = await poging();
      if (node?.source?.startsWith("https://")) {
        return {
          source: node.source,
          picture: node.picture?.startsWith("https://") ? node.picture : video.poster,
          length: typeof node.length === "number" ? node.length : null,
        };
      }
    } catch (error) {
      console.error(`[paid-ads] meta video ${video.id} van advertentie ${adId} niet opgehaald`, error);
    }
  }
  return null;
}

/** Zoveel posts tegelijk opvragen voor advertenties die op een bestaande post draaien. */
const POST_CONCURRENCY = 4;

/**
 * De copy en opbouw van de creatives van een rij advertenties, per
 * advertentie-ID. Advertenties die Meta niet (meer) kent ontbreken in het
 * resultaat. Draait een advertentie op een bestaande post zonder eigen tekst,
 * dan komt de tekst uit de post; lukt dat niet, dan blijft hij leeg.
 */
export async function fetchMetaCreativeDetails(
  adIds: string[],
  signal?: AbortSignal
): Promise<Map<string, CreativeDetails>> {
  const ads = await fetchMetaAdCreatives(adIds, signal);
  return new Map([...ads].map(([id, ad]) => [id, ad.details]));
}

/** Een advertentie met zijn naam, campagne en creative. */
export interface MetaAdCreative {
  id: string;
  naam: string | null;
  campagne: string | null;
  details: CreativeDetails;
}

/** Als `fetchMetaCreativeDetails`, met de naam en campagne van de advertentie erbij. */
export async function fetchMetaAdCreatives(
  adIds: string[],
  signal?: AbortSignal
): Promise<Map<string, MetaAdCreative>> {
  const config = getConfig();
  const ids = [...new Set(adIds.filter(isMetaId))];
  const ads = new Map<string, MetaAdCreative>();
  if (ids.length === 0) return ads;

  const { nodes, error } = await fetchFromAccount<{
    name?: string;
    campaign?: { name?: string };
    creative?: MetaCreativeRaw;
  }>(config, "ads", ids, `name,campaign{name},${CREATIVE_VELDEN}`, signal);
  if (error) console.error("[paid-ads] meta creatives deels niet opgehaald", error);
  const out = new Map<string, CreativeDetails>();
  for (const [id, node] of nodes) {
    out.set(id, normaliseerCreative(node.creative));
    ads.set(id, { id, naam: node.name ?? null, campagne: node.campaign?.name ?? null, details: out.get(id)! });
  }

  const zonderTekst = [...out].flatMap(([id, d]) => {
    const post = postZonderTekst(d);
    return post ? [{ id, post }] : [];
  });
  for (let i = 0; i < zonderTekst.length; i += POST_CONCURRENCY) {
    await Promise.all(
      zonderTekst.slice(i, i + POST_CONCURRENCY).map(async ({ id, post }) => {
        try {
          const body = await graphGet<{ message?: string }>(config, post, { fields: "message" });
          const ad = ads.get(id)!;
          ads.set(id, { ...ad, details: metPostTekst(ad.details, body.message) });
        } catch (err) {
          console.error(`[paid-ads] meta post ${post} van advertentie ${id} niet opgehaald`, err);
        }
      })
    );
  }
  return ads;
}

/**
 * Zoveel objecten per aanvraag. Het filter op id gaat in de URL mee, dus niet
 * eindeloos veel tegelijk.
 */
const ACCOUNT_BATCH = 50;

/** Wat `fetchFromAccount` oplevert: de objecten die binnenkwamen, en waarom de rest niet. */
interface NodeResult<T> {
  nodes: Map<string, T>;
  /** Hoeveel gevraagde objecten ontbreken doordat hun blok mislukte. */
  failed: number;
  /** De fout van het eerste mislukte blok; `null` als alles binnenkwam. */
  error: unknown;
}

/**
 * Haalt velden op van advertentiesets (of andere objecten onder het account)
 * via de lijst van het account, gefilterd op id: vijftig per aanvraag, twee
 * aanvragen tegelijk.
 *
 * Losse objecten per `?ids=a,b,c` opvragen kan sinds Graph v26 niet meer. De
 * lijst van het account slaat een verwijderd object gewoon over, in plaats van
 * de hele aanvraag te weigeren.
 *
 * Een mislukt blok neemt de andere niet mee: wat binnenkwam blijft staan, en
 * het resultaat zegt hoeveel er ontbreekt. Alleen als niets binnenkomt, gooit
 * deze functie de fout zelf.
 */
async function fetchFromAccount<T>(
  config: MetaConfig,
  edge: "adsets" | "ads",
  ids: string[],
  fields: string,
  signal?: AbortSignal
): Promise<NodeResult<T>> {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += ACCOUNT_BATCH) batches.push(ids.slice(i, i + ACCOUNT_BATCH));

  const result: NodeResult<T> = { nodes: new Map(), failed: 0, error: null };
  for (let i = 0; i < batches.length; i += CHUNK_CONCURRENCY) {
    const group = batches.slice(i, i + CHUNK_CONCURRENCY);
    const settled = await Promise.allSettled(
      group.map((batch) => fetchAccountBatch<T>(config, edge, batch, fields, signal))
    );
    settled.forEach((outcome, j) => {
      if (outcome.status === "rejected") {
        result.failed += group[j].length;
        result.error ??= outcome.reason;
        return;
      }
      for (const [id, node] of outcome.value) result.nodes.set(id, node);
    });
  }

  if (result.error && result.nodes.size === 0) throw result.error;
  return result;
}

/** Eén blok id's uit de lijst van het account, met alle pagina's. */
function fetchAccountBatch<T>(
  config: MetaConfig,
  edge: "adsets" | "ads",
  batch: string[],
  fields: string,
  signal?: AbortSignal
): Promise<Map<string, T>> {
  return fetchAccountList<T>(config, edge, fields, [{ field: "id", operator: "IN", value: batch }], ACCOUNT_BATCH, signal);
}

/** De lijst van het account met een filter, met alle pagina's (tot `MAX_PAGES`). */
async function fetchAccountList<T>(
  config: MetaConfig,
  edge: "adsets" | "ads",
  fields: string,
  filtering: { field: string; operator: string; value: string[] }[],
  limit: number,
  signal?: AbortSignal
): Promise<Map<string, T>> {
  const url = new URL(`${GRAPH_HOST}/${config.apiVersion}/${config.accountPath}/${edge}`);
  url.searchParams.set("fields", `id,${fields}`);
  url.searchParams.set("filtering", JSON.stringify(filtering));
  url.searchParams.set("limit", String(limit));

  const out = new Map<string, T>();
  let next: string | undefined = url.toString();
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const res = await fetch(next, {
      headers: { Authorization: `Bearer ${config.token}`, Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    const text = await res.text();
    let body: { data?: (T & { id?: string })[]; paging?: { next?: string }; error?: { message?: string } };
    try {
      body = JSON.parse(text);
    } catch {
      throw new ConnectorRequestError(
        `Meta gaf een onleesbaar antwoord (${res.status}).`,
        res.status,
        redact(text.slice(0, 300), config.token)
      );
    }
    if (!res.ok || body.error) {
      const detail = redact(body.error?.message ?? text.slice(0, 300), config.token);
      throw new ConnectorRequestError(`Meta Graph API — ${res.status}: ${detail}`, res.status, detail);
    }
    for (const node of body.data ?? []) if (node.id) out.set(node.id, node);
    next = body.paging?.next;
  }
  return out;
}

/* ------------------------------------------- analyse op /yves/paid-ads -- */

/** Het account dat Paid Ads leest, met `act_`. */
export function metaAccountPath(): string {
  return getConfig().accountPath;
}

/**
 * De kerncijfers van campagnes, advertentiesets en advertenties, met dezelfde
 * definities als het dashboard maar zonder de extra's (dagreeks, demografie,
 * targeting). Voor de analyse op `/yves/paid-ads`. `context` bevat elke
 * campagne, ook zonder volume, zodat een advertentieset altijd zijn campagne
 * en exploitatie vindt.
 */
export async function fetchMetaKern(
  window: FetchWindow,
  options: { ads?: boolean; signal?: AbortSignal } = {}
): Promise<{
  context: Map<string, CampaignContext>;
  adSets: PaidAdsAdSet[];
  ads: PaidAdsAd[];
  /** Per eigen resultaat dat meetelde: hoe het in deze periode geteld is. */
  status: Map<string, EigenResultaatStatus>;
}> {
  const config = getConfig();
  const { signal } = options;
  const campaignRows = await fetchInsights(config, "campaign", CAMPAIGN_FIELDS, window, { signal });
  const context = toContext(campaignRows);
  const [{ resultaatVoor, status }, adSetRows, adRows] = await Promise.all([
    eigenResultaten(config, context, window),
    fetchInsights(config, "adset", ADSET_FIELDS, window, { signal }),
    options.ads ? fetchInsights(config, "ad", AD_FIELDS, window, { signal }) : Promise.resolve([]),
  ]);
  const adSets = toAdSets(config, adSetRows, context, resultaatVoor);
  const ads = toAds(config, adRows, context, resultaatVoor);
  if (ads.length) {
    const statuses = await fetchFromAccount<MetaAdStatus>(config, "ads", ads.map((a) => a.id), "status,effective_status", signal)
      .then((result) => ({ nodes: result.nodes, error: result.error }))
      .catch((error: unknown) => ({ nodes: null, error }));
    for (const ad of ads) ad.active = adIsActive(ad.id, statuses);
  }
  return { context, adSets, ads, status };
}

/** Een aangepaste conversie van het account. In Insights telt hij als `offsite_conversion.custom.<id>`. */
export interface MetaAangepasteConversie {
  id: string;
  name?: string;
  custom_event_type?: string;
  rule?: string;
  is_archived?: boolean;
  /** Wanneer hij is aangemaakt: "2026-12-16T10:15:00+0100". */
  creation_time?: string;
}

/** De aangepaste conversies van het account (eerste 500). */
async function haalAangepasteConversies(config: MetaConfig, signal?: AbortSignal): Promise<MetaAangepasteConversie[]> {
  const body = await graphGet<{ data?: MetaAangepasteConversie[] }>(
    config,
    `${config.accountPath}/customconversions`,
    { fields: "id,name,custom_event_type,rule,is_archived,creation_time", limit: "500" },
    signal
  );
  return body.data ?? [];
}

/** Instellingen van een advertentieset die niet in Insights staan. Budgetten in centen, als tekst. */
export interface MetaAdSetInstellingen {
  name?: string;
  status?: string;
  effective_status?: string;
  start_time?: string;
  end_time?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  optimization_goal?: string;
  bid_strategy?: string;
  /** Bij een budget op campagneniveau staat het hier. */
  campaign?: { id?: string; daily_budget?: string; lifetime_budget?: string; bid_strategy?: string; stop_time?: string };
}

/** Status, start, budget en biedstrategie per advertentieset. Een mislukt blok laat de rest staan. */
export async function fetchMetaAdSetInstellingen(
  ids: string[],
  signal?: AbortSignal
): Promise<Map<string, MetaAdSetInstellingen>> {
  if (!ids.length) return new Map();
  const config = getConfig();
  const result = await fetchFromAccount<MetaAdSetInstellingen>(
    config,
    "adsets",
    ids,
    "name,status,effective_status,start_time,end_time,daily_budget,lifetime_budget,optimization_goal,bid_strategy,campaign{id,daily_budget,lifetime_budget,bid_strategy,stop_time}",
    signal
  );
  if (result.error) console.warn(`[paid-ads] meta instellingen: ${result.failed} van ${ids.length} niet opgehaald`, result.error);
  return result.nodes;
}

/** Een advertentieset die aan staat, met zijn planning. Budgetten in centen, als tekst. */
export interface MetaAdSetPlanning {
  id: string;
  name?: string;
  effective_status?: string;
  start_time?: string;
  end_time?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  campaign?: { id?: string; name?: string; daily_budget?: string; lifetime_budget?: string; stop_time?: string };
}

/** Een advertentie die aan staat, met zijn advertentieset en campagne. */
export interface MetaAdPlanning {
  id: string;
  name?: string;
  status?: string;
  effective_status?: string;
  adset_id?: string;
  campaign_id?: string;
}

const AD_PLANNING_FIELDS = "name,status,effective_status,adset_id,campaign_id";

/**
 * Alle advertenties van het account die aan staan of zelf gepauzeerd zijn
 * (niet afgekeurd, gearchiveerd of verwijderd). Voor de planning op
 * `/yves/paid-ads`.
 */
export async function fetchMetaAdPlanning(signal?: AbortSignal): Promise<MetaAdPlanning[]> {
  const config = getConfig();
  const nodes = await fetchAccountList<MetaAdPlanning>(
    config,
    "ads",
    AD_PLANNING_FIELDS,
    [{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED"] }],
    PAGE_SIZE,
    signal
  );
  return [...nodes.values()];
}

/** Deze advertenties, wat hun stand ook is; een verwijderde ontbreekt. */
export async function fetchMetaAdsOpId(ids: string[], signal?: AbortSignal): Promise<Map<string, MetaAdPlanning>> {
  if (!ids.length) return new Map();
  const result = await fetchFromAccount<MetaAdPlanning>(getConfig(), "ads", ids, AD_PLANNING_FIELDS, signal);
  if (result.error) throw result.error;
  return result.nodes;
}

/**
 * Alle advertentiesets van het account die aan staan (ook die nog moeten
 * beginnen), met start, einde en budget. Voor de planning op `/yves/paid-ads`.
 */
export async function fetchMetaAdSetPlanning(signal?: AbortSignal): Promise<MetaAdSetPlanning[]> {
  const config = getConfig();
  const nodes = await fetchAccountList<MetaAdSetPlanning>(
    config,
    "adsets",
    "name,effective_status,start_time,end_time,daily_budget,lifetime_budget,campaign{id,name,daily_budget,lifetime_budget,stop_time}",
    [{ field: "effective_status", operator: "IN", value: ["ACTIVE"] }],
    PAGE_SIZE,
    signal
  );
  return [...nodes.values()];
}

/**
 * Wat elke advertentieset sinds de start heeft uitgegeven, in euro's. Mag
 * mislukken: dan ontbreekt alleen dit getal.
 */
export async function fetchMetaAdSetTotaal(ids: string[], signal?: AbortSignal): Promise<Map<string, number>> {
  const uit = new Map<string, number>();
  if (!ids.length) return uit;
  try {
    const config = getConfig();
    const result = await fetchFromAccount<{ insights?: { data?: { spend?: string }[] } }>(
      config,
      "adsets",
      ids,
      "insights.date_preset(maximum){spend}",
      signal
    );
    for (const [id, node] of result.nodes) {
      const spend = node.insights?.data?.[0]?.spend;
      if (spend !== undefined) uit.set(id, num(spend));
    }
  } catch (error) {
    console.warn("[paid-ads] meta totale besteding niet opgehaald", error);
  }
  return uit;
}

/* ---------------------------------------------------------- targeting -- */

/** De delen van Metas targeting-spec die het dashboard toont. */
interface MetaTargeting {
  age_min?: number;
  age_max?: number;
  /** 1 = mannen, 2 = vrouwen; leeg is iedereen. */
  genders?: number[];
  geo_locations?: {
    countries?: string[];
    regions?: { name?: string }[];
    cities?: { name?: string; radius?: number; distance_unit?: string }[];
    zips?: { name?: string; key?: string }[];
    custom_locations?: { name?: string; radius?: number; distance_unit?: string }[];
  };
  custom_audiences?: { name?: string }[];
  excluded_custom_audiences?: { name?: string }[];
  flexible_spec?: {
    interests?: { name?: string }[];
    behaviors?: { name?: string }[];
    life_events?: { name?: string }[];
  }[];
  targeting_automation?: { advantage_audience?: number };
}

function names(list: { name?: string }[] | undefined): string[] {
  return (list ?? []).map((item) => item.name).filter((n): n is string => Boolean(n));
}

function radius(item: { radius?: number; distance_unit?: string }): string {
  return item.radius ? ` +${item.radius} ${item.distance_unit === "mile" ? "mi" : "km"}` : "";
}

/** Metas targeting-spec naar leesbare labels. */
function summarizeTargeting(t: MetaTargeting): PaidTargeting {
  const min = t.age_min ?? 18;
  const max = t.age_max ?? 65;
  const geo = t.geo_locations ?? {};
  return {
    audiences: names(t.custom_audiences),
    excluded: names(t.excluded_custom_audiences),
    interests: [
      ...new Set(
        (t.flexible_spec ?? []).flatMap((spec) => [
          ...names(spec.interests),
          ...names(spec.behaviors),
          ...names(spec.life_events),
        ])
      ),
    ],
    // Metas standaard is 18 tot 65+; dat is geen leeftijdskeuze.
    age: min === 18 && max === 65 ? null : `${min}-${max >= 65 ? "65+" : max}`,
    gender:
      t.genders?.length === 1 ? (t.genders[0] === 2 ? "Vrouwen" : "Mannen") : null,
    locations: [
      ...(geo.countries ?? []),
      ...names(geo.regions),
      ...(geo.cities ?? []).filter((c) => c.name).map((c) => `${c.name}${radius(c)}`),
      ...(geo.zips ?? []).map((z) => z.name ?? z.key).filter((z): z is string => Boolean(z)),
      ...(geo.custom_locations ?? []).map((c) => `${c.name ?? "Eigen locatie"}${radius(c)}`),
    ],
    expanded: t.targeting_automation?.advantage_audience === 1,
  };
}

/**
 * Campagnes van een vergelijkingsperiode, met dezelfde fase- en
 * exploitatielogica als de hoofdperiode — zo vergelijkt het dashboard appels
 * met appels, ook als er gefilterd is.
 */
async function fetchCampaigns(window: FetchWindow, signal?: AbortSignal): Promise<PaidAdsCampaign[]> {
  const config = getConfig();
  const rows = await fetchInsights(config, "campaign", CAMPAIGN_FIELDS, window, { signal });
  const { resultaatVoor } = await eigenResultaten(config, toContext(rows), window);
  return toCampaigns(config, rows, resultaatVoor).campaigns;
}

export const metaConnector: PaidConnector = {
  platform: "meta",
  isConfigured: isMetaConfigured,
  reportsRevenue: true,
  fetchAll,
  fetchCampaigns,
};
