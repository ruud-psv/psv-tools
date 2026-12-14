import { ALLE_TOOLS, toolNaam } from "@/lib/gebruik/pad";
import type { KpiWaarde, Periode } from "@/lib/gebruik/rapport";
import { dagenVanTot, dagPlus } from "@/lib/gebruik/tijd";

import { actiefModel, MODEL_PLEKKEN, MODEL_PRIJZEN, modelNaam, type ModelKeuze, type ModelPlek } from "./config";

/**
 * Modelgebruik: per plek uit de Model garden hoeveel prompts er naar Claude
 * gingen, hoeveel tokens dat kostte en welk model antwoordde. Voor Beheer >
 * Gebruik > Modelgebruik; zie `docs/gebruik.md`.
 *
 * Er zit geen collega in: geen e-mailadres, geen pseudoniem, geen tekst van de
 * vraag of het antwoord. Alleen de plek, het model en de aantallen tokens.
 *
 * Dit bestand is puur (geen opslag), zodat het zonder Blob te testen is. Het
 * vastleggen staat in `./meten.ts`, de opslag in `./gebruik-opslag.ts`.
 */

/** Tokens en aanroepen, zoals de API ze per antwoord in `usage` teruggeeft. */
export interface Tokens {
  /** API-aanroepen. Eén prompt kan er meer hebben: tool-rondes of een nieuwe poging. */
  aanroepen: number;
  /** Invoertokens die niet uit de cache kwamen en er ook niet in gingen. */
  invoer: number;
  uitvoer: number;
  /** Invoertokens uit de cache (veel goedkoper). */
  cacheLezen: number;
  /** Invoertokens die in de cache werden gezet (iets duurder). */
  cacheSchrijven: number;
}

/** Eén prompt aan een plek, zoals hij in de opslag staat. */
export interface ModelPrompt {
  plek: string;
  /** Tijd van de server, ISO. */
  ts: string;
  /** Per model dat antwoordde: meestal één, bij een fallback naar een ander model twee. */
  modellen: Record<string, Tokens>;
}

/** Eén bestand met ruwe prompts. */
export interface RuwePrompts {
  prompts: ModelPrompt[];
}

export interface PlekTotaal {
  prompts: number;
  modellen: Record<string, Tokens & { prompts: number }>;
}

/** De optelling van een uur of een dag. */
export interface ModelTotaal {
  plekken: Record<string, PlekTotaal>;
}

export interface ModelDag extends ModelTotaal {
  /** JJJJ-MM-DD, Nederlandse tijd. */
  dag: string;
}

/** Wat we uit een antwoord van de API lezen; past op `Message` en `BetaMessage` van de SDK. */
export interface ApiAntwoord {
  model?: string | null;
  usage?: {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  } | null;
}

/* ---------- Vastleggen ---------- */

const PLEK_IDS = new Set(MODEL_PLEKKEN.map((p) => p.id));
const MODEL_ID = /^[a-z0-9][a-z0-9._:@-]{0,99}$/i;
export const ONBEKEND_MODEL = "onbekend";

function aantal(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function leegTokens(): Tokens {
  return { aanroepen: 0, invoer: 0, uitvoer: 0, cacheLezen: 0, cacheSchrijven: 0 };
}

function telBij(doel: Tokens, bij: Tokens): void {
  doel.aanroepen += bij.aanroepen;
  doel.invoer += bij.invoer;
  doel.uitvoer += bij.uitvoer;
  doel.cacheLezen += bij.cacheLezen;
  doel.cacheSchrijven += bij.cacheSchrijven;
}

/**
 * Van de antwoorden van één prompt naar wat we bewaren: per model de tokens
 * opgeteld. `null` als het geen bekende plek is of er geen antwoord was.
 */
export function maakPrompt(plek: string, antwoorden: readonly (ApiAntwoord | null | undefined)[], nu: Date): ModelPrompt | null {
  if (!PLEK_IDS.has(plek)) return null;
  const modellen: Record<string, Tokens> = {};
  for (const a of antwoorden) {
    if (!a) continue;
    const model = typeof a.model === "string" && MODEL_ID.test(a.model) ? a.model : ONBEKEND_MODEL;
    const t = (modellen[model] ??= leegTokens());
    telBij(t, {
      aanroepen: 1,
      invoer: aantal(a.usage?.input_tokens),
      uitvoer: aantal(a.usage?.output_tokens),
      cacheLezen: aantal(a.usage?.cache_read_input_tokens),
      cacheSchrijven: aantal(a.usage?.cache_creation_input_tokens),
    });
  }
  if (Object.keys(modellen).length === 0) return null;
  return { plek, ts: nu.toISOString(), modellen };
}

/* ---------- Optellen ---------- */

function isTokens(t: unknown): t is Partial<Tokens> {
  return Boolean(t) && typeof t === "object";
}

/** Telt prompts op tot een totaal. Wat niet klopt, laat het weg. */
export function telPromptsOp(prompts: readonly unknown[]): ModelTotaal {
  const plekken: Record<string, PlekTotaal> = {};
  for (const p of prompts) {
    const prompt = p as Partial<ModelPrompt> | null;
    if (!prompt || typeof prompt.plek !== "string" || !prompt.modellen || typeof prompt.modellen !== "object") continue;
    const modellen = Object.entries(prompt.modellen).filter(([model, t]) => MODEL_ID.test(model) && isTokens(t));
    if (modellen.length === 0) continue;
    const plek = (plekken[prompt.plek] ??= { prompts: 0, modellen: {} });
    plek.prompts += 1;
    for (const [model, t] of modellen) {
      const doel = (plek.modellen[model] ??= { ...leegTokens(), prompts: 0 });
      doel.prompts += 1;
      telBij(doel, {
        aanroepen: aantal(t.aanroepen),
        invoer: aantal(t.invoer),
        uitvoer: aantal(t.uitvoer),
        cacheLezen: aantal(t.cacheLezen),
        cacheSchrijven: aantal(t.cacheSchrijven),
      });
    }
  }
  return { plekken };
}

/** Voegt totalen samen (uren tot een dag, dagen tot een periode). */
export function voegModelTotalenSamen(totalen: readonly ModelTotaal[]): ModelTotaal {
  const plekken: Record<string, PlekTotaal> = {};
  for (const totaal of totalen) {
    for (const [id, p] of Object.entries(totaal?.plekken ?? {})) {
      const plek = (plekken[id] ??= { prompts: 0, modellen: {} });
      plek.prompts += aantal(p.prompts);
      for (const [model, t] of Object.entries(p.modellen ?? {})) {
        const doel = (plek.modellen[model] ??= { ...leegTokens(), prompts: 0 });
        doel.prompts += aantal(t.prompts);
        telBij(doel, t);
      }
    }
  }
  return { plekken };
}

/* ---------- Kosten ---------- */

/** Cache schrijven kost 1,25× de invoerprijs, cache lezen 0,1× (Anthropic API). */
const CACHE_SCHRIJVEN = 1.25;
const CACHE_LEZEN = 0.1;

export function prijsVan(model: string): { invoer: number; uitvoer: number } | null {
  return MODEL_PRIJZEN[model] ?? MODEL_PRIJZEN[model.replace(/-\d{8}$/, "")] ?? null;
}

/** Indicatieve kosten in dollar; `null` als de prijs van het model onbekend is. */
export function kostenVan(model: string, t: Tokens): number | null {
  const prijs = prijsVan(model);
  if (!prijs) return null;
  const invoer = t.invoer + t.cacheSchrijven * CACHE_SCHRIJVEN + t.cacheLezen * CACHE_LEZEN;
  return (invoer * prijs.invoer + t.uitvoer * prijs.uitvoer) / 1_000_000;
}

/** Alle invoertokens, met en zonder cache. */
export function tokensIn(t: Tokens): number {
  return t.invoer + t.cacheLezen + t.cacheSchrijven;
}

/* ---------- Rapport ---------- */

export interface ModelRegel extends Tokens {
  model: string;
  naam: string;
  prompts: number;
  kosten: number | null;
}

export interface PlekRegel extends Tokens {
  id: string;
  naam: string;
  beschrijving: string;
  prompts: number;
  promptsVorige: number;
  kosten: number | null;
  /** Er is gebruik van een model zonder bekende prijs: de kosten zijn te laag. */
  kostenOnvolledig: boolean;
  /** Welke modellen antwoordden, meeste tokens eerst. */
  modellen: ModelRegel[];
  /** Wat de plek nu gebruikt volgens de Model garden; `null` voor een plek die niet meer bestaat. */
  nu: { model: string; naam: string; gekozen: boolean } | null;
}

export interface ToolModelRij extends Tokens {
  /** De href van de tool, of `plek:<id>` voor een plek zonder eigen tool. */
  tool: string;
  naam: string;
  href: string | null;
  prompts: number;
  promptsVorige: number;
  kosten: number | null;
  kostenVorige: number | null;
  kostenOnvolledig: boolean;
  /** Laatste dag met een prompt in het venster. */
  laatst: string | null;
  modellen: ModelRegel[];
  plekken: PlekRegel[];
}

export interface ModelRapport {
  vandaag: string;
  periode: { van: string; tot: string; dagen: Periode };
  vorige: { van: string; tot: string };
  /** De eerste dag met cijfers, of `null` als er nog niets is opgeteld. */
  metenSinds: string | null;
  kpi: {
    prompts: KpiWaarde;
    tokensIn: KpiWaarde;
    tokensUit: KpiWaarde;
    /** Indicatief, in dollar. */
    kosten: KpiWaarde;
  };
  kostenOnvolledig: boolean;
  /** Per tool, meeste tokens eerst. Ook tools met een plek maar zonder prompts. */
  tools: ToolModelRij[];
  /** Per model over alle plekken, meeste tokens eerst. */
  modellen: ModelRegel[];
}

/** Bij welke tool een plek hoort: de tool uit `lib/tools.ts`, anders de plek zelf. */
function toolVan(plek: ModelPlek | undefined, id: string): { tool: string; naam: string; href: string | null } {
  if (plek?.href && ALLE_TOOLS.some((t) => t.href === plek.href)) {
    return { tool: plek.href, naam: toolNaam(plek.href), href: plek.href };
  }
  return { tool: `plek:${id}`, naam: plek?.naam ?? id, href: plek?.href ?? null };
}

function modelRegels(modellen: Record<string, Tokens & { prompts: number }>): ModelRegel[] {
  return Object.entries(modellen)
    .map(([model, t]) => ({ ...t, model, naam: model === ONBEKEND_MODEL ? "Onbekend model" : modelNaam(model), kosten: kostenVan(model, t) }))
    .sort((a, b) => tokensIn(b) + b.uitvoer - (tokensIn(a) + a.uitvoer) || a.model.localeCompare(b.model));
}

function som(regels: readonly Tokens[]): Tokens {
  const uit = leegTokens();
  for (const r of regels) telBij(uit, r);
  return uit;
}

/** Opgetelde kosten; `null` als geen enkel model een prijs heeft. */
function somKosten(regels: readonly { kosten: number | null }[]): number | null {
  const bekend = regels.filter((r) => r.kosten !== null);
  return bekend.length === 0 ? null : bekend.reduce((s, r) => s + r.kosten!, 0);
}

function onvolledig(regels: readonly { kosten: number | null; aanroepen: number }[]): boolean {
  return regels.some((r) => r.kosten === null && r.aanroepen > 0);
}

/** Per model opgeteld, over plekken heen. */
function perModel(lijsten: Iterable<Record<string, Tokens & { prompts: number }>>): Record<string, Tokens & { prompts: number }> {
  const uit: Record<string, Tokens & { prompts: number }> = {};
  for (const modellen of lijsten) {
    for (const [model, t] of Object.entries(modellen)) {
      const doel = (uit[model] ??= { ...leegTokens(), prompts: 0 });
      doel.prompts += t.prompts;
      telBij(doel, t);
    }
  }
  return uit;
}

const modellenVan = (totaal: ModelTotaal) => Object.values(totaal.plekken).map((p) => p.modellen);

export function maakModelRapport({
  dagen,
  periode,
  vandaag,
  metenSinds,
  keuzes = {},
}: {
  dagen: Map<string, ModelTotaal>;
  periode: Periode;
  vandaag: string;
  metenSinds: string | null;
  /** De keuzes uit de Model garden, voor het model dat een plek nu gebruikt. */
  keuzes?: Record<string, ModelKeuze>;
}): ModelRapport {
  const van = dagPlus(vandaag, -(periode - 1));
  const vorigeTot = dagPlus(van, -1);
  const vorigeVan = dagPlus(vorigeTot, -(periode - 1));
  const uit = (lijst: string[]) => voegModelTotalenSamen(lijst.map((d) => dagen.get(d)).filter((d): d is ModelTotaal => Boolean(d)));
  const nu = uit(dagenVanTot(van, vandaag));
  const vorig = uit(dagenVanTot(vorigeVan, vorigeTot));

  // Laatste dag met een prompt, per plek, over het hele venster.
  const laatst = new Map<string, string>();
  for (const d of [...dagen.keys()].sort()) {
    for (const [id, p] of Object.entries(dagen.get(d)!.plekken)) if (p.prompts > 0) laatst.set(id, d);
  }

  const plekIds = new Set([...MODEL_PLEKKEN.map((p) => p.id), ...Object.keys(nu.plekken), ...Object.keys(vorig.plekken)]);
  const perTool = new Map<string, { tool: ReturnType<typeof toolVan>; plekken: PlekRegel[]; laatst: string | null; vorigeRegels: ModelRegel[] }>();
  for (const id of plekIds) {
    const config = MODEL_PLEKKEN.find((p) => p.id === id);
    const p = nu.plekken[id];
    const v = vorig.plekken[id];
    const modellen = modelRegels(p?.modellen ?? {});
    const vorigeRegels = modelRegels(v?.modellen ?? {});
    const actief = config ? actiefModel(config, keuzes[id]) : null;
    const regel: PlekRegel = {
      ...som(modellen),
      id,
      naam: config?.naam ?? id,
      beschrijving: config?.beschrijving ?? "Deze plek staat niet meer in de Model garden.",
      prompts: p?.prompts ?? 0,
      promptsVorige: v?.prompts ?? 0,
      kosten: somKosten(modellen),
      kostenOnvolledig: onvolledig(modellen),
      modellen,
      nu: actief ? { model: actief.model, naam: modelNaam(actief.model), gekozen: actief.gekozen } : null,
    };
    const tool = toolVan(config, id);
    const groep = perTool.get(tool.tool) ?? { tool, plekken: [], laatst: null, vorigeRegels: [] };
    groep.plekken.push(regel);
    groep.vorigeRegels.push(...vorigeRegels);
    const dag = laatst.get(id) ?? null;
    if (dag && (!groep.laatst || dag > groep.laatst)) groep.laatst = dag;
    perTool.set(tool.tool, groep);
  }

  const gewicht = (t: Tokens) => tokensIn(t) + t.uitvoer;
  const tools: ToolModelRij[] = [...perTool.values()].map(({ tool, plekken, laatst: laatsteDag, vorigeRegels }) => {
    plekken.sort((a, b) => gewicht(b) - gewicht(a) || b.prompts - a.prompts || a.naam.localeCompare(b.naam, "nl"));
    // Per model over de plekken van de tool.
    const modellen = modelRegels(perModel(plekken.map((p) => Object.fromEntries(p.modellen.map((m) => [m.model, m])))));
    return {
      ...som(modellen),
      ...tool,
      prompts: plekken.reduce((s, p) => s + p.prompts, 0),
      promptsVorige: plekken.reduce((s, p) => s + p.promptsVorige, 0),
      kosten: somKosten(modellen),
      kostenVorige: somKosten(vorigeRegels),
      kostenOnvolledig: onvolledig(modellen),
      laatst: laatsteDag,
      modellen,
      plekken,
    };
  });
  tools.sort((a, b) => gewicht(b) - gewicht(a) || b.prompts - a.prompts || a.naam.localeCompare(b.naam, "nl"));

  const modellenNu = modelRegels(perModel(modellenVan(nu)));
  const modellenVorig = modelRegels(perModel(modellenVan(vorig)));
  const totaalNu = som(modellenNu);
  const totaalVorig = som(modellenVorig);
  const prompts = (t: ModelTotaal) => Object.values(t.plekken).reduce((s, p) => s + p.prompts, 0);

  return {
    vandaag,
    periode: { van, tot: vandaag, dagen: periode },
    vorige: { van: vorigeVan, tot: vorigeTot },
    metenSinds,
    kpi: {
      prompts: { nu: prompts(nu), vorige: prompts(vorig) },
      tokensIn: { nu: tokensIn(totaalNu), vorige: tokensIn(totaalVorig) },
      tokensUit: { nu: totaalNu.uitvoer, vorige: totaalVorig.uitvoer },
      kosten: { nu: somKosten(modellenNu) ?? 0, vorige: somKosten(modellenVorig) ?? 0 },
    },
    kostenOnvolledig: onvolledig(modellenNu),
    tools,
    modellen: modellenNu,
  };
}
