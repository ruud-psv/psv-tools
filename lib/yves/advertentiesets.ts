import { derive, type DerivedMetrics } from "@/lib/paid-ads/derive";
import type { Aanbeveling, AanbevelingCijfers, Niveau } from "./analyse";
import { datumTekst, definitieTekst, definitieVoor, type ResultaatDefinitie } from "@/lib/paid-ads/resultaten";
import { teamDoelVoor, type CpaTeamDoel } from "@/lib/paid-ads/cpa-doelen";
import { benchmarkRegel, benchmarkVoor, type Benchmarks } from "./benchmarks";
import { isAfgelopen } from "./planning";
import type { CampaignContext, EigenResultaatStatus, MetaAdSetInstellingen } from "@/lib/paid-ads/connectors/meta";
import type { FetchWindow } from "@/lib/paid-ads/connectors/types";
import type { PaidAdsAd, PaidAdsAdSet, PaidPhase } from "@/lib/paid-ads/types";

/**
 * De cijfers voor de analyse op `/yves/paid-ads`, berekend zoals het Paid
 * Ads-dashboard: dezelfde koppeling met Meta, dezelfde definities
 * (`derive`), en de CPA-doelen per exploitatie uit het dashboard. Het model
 * krijgt deze tabel en hoeft de cijfers niet zelf op te halen. Puur: het
 * ophalen staat in `./advertentiesets-ophalen.ts`.
 */

const DAG_MS = 86_400_000;
/** Zoveel advertenties per advertentieset gaan mee, de grootste besteding eerst. */
const MAX_ADVERTENTIES = 6;

export interface Budget {
  /** Waar het budget staat: op de advertentieset, of op de campagne (CBO). */
  niveau: "advertentieset" | "campagne";
  soort: "dag" | "looptijd";
  euro: number;
  /** Het ID om een wijziging op te zetten. */
  entityId: string;
}

export interface AdvertentieRegel {
  id: string;
  naam: string;
  format: string | null;
  m: DerivedMetrics;
}

export interface AdvertentiesetRegel {
  id: string;
  naam: string;
  campagneId: string;
  campagne: string;
  exploitatie: string;
  fase: PaidPhase;
  dagenOnline: number;
  budget: Budget | null;
  biedstrategie: string | null;
  optimalisatie: string | null;
  /** Uitgegeven sinds de start, in euro's; `null` als het niet lukte. */
  totaalBesteed: number | null;
  /** De laatste volledige dagen. */
  nu: DerivedMetrics;
  /** Even lang daarvoor; `null` als hij toen niet of nauwelijks liep. */
  vorige: DerivedMetrics | null;
  cpaDoel: number | null;
  /** Hoe lang de advertentieset in totaal loopt (start tot einddatum), in dagen; `null` zonder einddatum. */
  looptijdDagen: number | null;
  /** Het team waar het CPA-doel bij hoort (zoals "PSV Vrouwen"), als er een doel per team is. */
  team: string | null;
  /** Een eigen resultaat (zoals "Tours | bestel nu"); `null` voor de standaard. */
  resultaat: string | null;
  /** Advertenties die aan staan, de grootste besteding eerst. */
  advertenties: AdvertentieRegel[];
}

export interface Selectie {
  regels: AdvertentiesetRegel[];
  /** Advertentiesets die aan staan maar nog in de leerfase zitten. */
  /** Advertentiesets in de leerfase: alleen de levering bekijken (startcontrole), geen oordeel over de CPA. */
  start: AdvertentiesetRegel[];
  /**
   * De eigen resultaten die meetelden. `precies`: alleen de aangepaste
   * conversie (nu en daarvoor); anders elke gebeurtenis van dat type.
   */
  resultaten: { definitie: ResultaatDefinitie; precies: boolean; vorigePrecies: boolean; sinds: string | null }[];
}

export interface Vensters {
  nu: FetchWindow;
  vorige: FetchWindow;
}

function isoDag(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** De laatste `dagen` volledige dagen tot en met gisteren, en even lang daarvoor. */
export function vensters(vandaag: string, dagen: number): Vensters {
  const t = new Date(`${vandaag}T00:00:00.000Z`).getTime();
  const dag = (n: number) => isoDag(new Date(t - n * DAG_MS));
  return {
    nu: { from: dag(dagen), to: dag(1) },
    vorige: { from: dag(2 * dagen), to: dag(dagen + 1) },
  };
}

/** Hele dagen sinds de start; Meta schrijft de tijdzone als `+0100`. */
export function dagenOnline(start: string | undefined, nu: Date): number | null {
  if (!start) return null;
  const t = Date.parse(start.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((nu.getTime() - t) / DAG_MS));
}

function centen(waarde: string | undefined): number {
  const n = Number(waarde);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Waar het budget staat en hoeveel; Meta geeft het in centen. */
export function budgetVan(inst: MetaAdSetInstellingen, adSetId: string, campagneId: string): Budget | null {
  if (centen(inst.daily_budget)) return { niveau: "advertentieset", soort: "dag", euro: centen(inst.daily_budget) / 100, entityId: adSetId };
  if (centen(inst.lifetime_budget)) {
    return { niveau: "advertentieset", soort: "looptijd", euro: centen(inst.lifetime_budget) / 100, entityId: adSetId };
  }
  const c = inst.campaign ?? {};
  const id = c.id ?? campagneId;
  if (centen(c.daily_budget)) return { niveau: "campagne", soort: "dag", euro: centen(c.daily_budget) / 100, entityId: id };
  if (centen(c.lifetime_budget)) return { niveau: "campagne", soort: "looptijd", euro: centen(c.lifetime_budget) / 100, entityId: id };
  return null;
}

export interface SelectieInvoer {
  context: Map<string, CampaignContext>;
  /** Advertentiesets met cijfers over de laatste dagen. */
  adSets: PaidAdsAdSet[];
  ads: PaidAdsAd[];
  /** Dezelfde advertentiesets over de periode daarvoor. */
  vorige: PaidAdsAdSet[];
  instellingen: Map<string, MetaAdSetInstellingen>;
  totaal: Map<string, number>;
  /** CPA-doel in euro's per exploitatie, zoals het dashboard ze bewaart. */
  doelen: Record<string, number>;
  nu: Date;
  /** Leerfase in dagen: wie korter loopt, krijgt geen aanbeveling. */
  minDagen: number;
  /** Eigen resultaten per exploitatie; hun CPA-doel gaat voor alle andere. */
  definities?: ResultaatDefinitie[];
  /** CPA-doelen per team (Kaartverkoop); gaan voor het doel van de exploitatie uit het dashboard. */
  teamDoelen?: CpaTeamDoel[];
  /** Per definitie (op naam): hoe hij nu en daarvoor geteld is. */
  status?: Map<string, EigenResultaatStatus>;
  statusVorige?: Map<string, EigenResultaatStatus>;
}

/** Hoort deze campagne bij de focus (tekst in de naam, hoofdletters maken niet uit)? */
export function inFocus(campagne: string, focus: string): boolean {
  const f = focus.trim().toLowerCase();
  return !f || campagne.toLowerCase().includes(f);
}

/**
 * De advertentiesets voor de analyse: ze staan nu aan (effective_status
 * ACTIVE), zijn niet afgelopen en lopen langer dan de leerfase. Die in de
 * leerfase gaan apart mee, voor de startcontrole (alleen de levering). De
 * grootste besteding eerst.
 */
export function selecteer(input: SelectieInvoer): Selectie {
  const vorige = new Map(input.vorige.map((s) => [s.id, s]));
  const regels: AdvertentiesetRegel[] = [];
  const start: AdvertentiesetRegel[] = [];

  for (const set of input.adSets) {
    const inst = input.instellingen.get(set.id);
    // Afgelopen (einddatum van set of campagne voorbij): Meta laat hem op aan staan, maar hij levert niets.
    if (!inst || inst.effective_status !== "ACTIVE" || isAfgelopen(inst, input.nu)) continue;
    const dagen = dagenOnline(inst.start_time, input.nu);
    if (dagen === null) continue;
    const ctx = input.context.get(set.campaignId);
    const exploitatie = ctx?.businessUnit ?? "Onbekend";
    const definitie = definitieVoor(exploitatie, set.phase, input.definities ?? []);
    const team = definitie ? null : teamDoelVoor(exploitatie, set.phase, [ctx?.name ?? "", set.name], input.teamDoelen ?? []);
    const eerder = vorige.get(set.id);
    const begin = Date.parse((inst.start_time ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    const eind = Date.parse((inst.end_time ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    const lijst = dagen <= input.minDagen ? start : regels;
    lijst.push({
      id: set.id,
      naam: set.name,
      campagneId: set.campaignId,
      campagne: ctx?.name ?? set.campaignId,
      exploitatie,
      fase: set.phase,
      dagenOnline: dagen,
      budget: budgetVan(inst, set.id, set.campaignId),
      biedstrategie: inst.bid_strategy ?? inst.campaign?.bid_strategy ?? null,
      optimalisatie: inst.optimization_goal ?? null,
      totaalBesteed: input.totaal.get(set.id) ?? null,
      nu: derive(set.metrics),
      vorige: eerder ? derive(eerder.metrics) : null,
      cpaDoel: definitie?.cpaDoel ?? team?.cpaDoel ?? input.doelen[exploitatie] ?? null,
      looptijdDagen: Number.isFinite(begin) && Number.isFinite(eind) && eind > begin ? Math.round((eind - begin) / DAG_MS) : null,
      team: team?.team ?? null,
      resultaat: definitie?.naam ?? null,
      advertenties: input.ads
        .filter((a) => a.adSetId === set.id && a.active !== false)
        .sort((a, b) => b.metrics.spend - a.metrics.spend)
        .slice(0, MAX_ADVERTENTIES)
        .map((a) => ({ id: a.id, naam: a.name, format: a.format, m: derive(a.metrics) })),
    });
  }

  regels.sort((a, b) => b.nu.spend - a.nu.spend);
  start.sort((a, b) => b.nu.spend - a.nu.spend);
  // Alleen de eigen resultaten die bij een advertentieset in de analyse horen.
  const gebruikt = new Set([...regels, ...start].map((r) => r.resultaat).filter(Boolean));
  const resultaten = (input.definities ?? [])
    .filter((d) => gebruikt.has(d.naam))
    .map((definitie) => {
      const nu = input.status?.get(definitie.naam) ?? { precies: false, sinds: null };
      const vorige = input.statusVorige?.get(definitie.naam) ?? nu;
      return { definitie, precies: nu.precies, vorigePrecies: vorige.precies, sinds: nu.sinds };
    });
  return { regels, start, resultaten };
}

/**
 * Hoeveel van wat het budget zou uitgeven er werkelijk is uitgegeven, in
 * procenten, voor de startcontrole: bij een dagbudget het dagbudget maal de
 * dagen online, bij een looptijdbudget het deel van de looptijd. `null` als
 * dat niet te zeggen is (budget op de campagne, geen einddatum, vandaag
 * gestart).
 */
export function benutting(r: Pick<AdvertentiesetRegel, "budget" | "dagenOnline" | "looptijdDagen" | "nu">): number | null {
  const b = r.budget;
  if (!b || b.niveau !== "advertentieset" || r.dagenOnline < 1) return null;
  const verwacht =
    b.soort === "dag" ? b.euro * r.dagenOnline : r.looptijdDagen ? (b.euro * r.dagenOnline) / r.looptijdDagen : null;
  if (!verwacht) return null;
  return Math.round((r.nu.spend / verwacht) * 100);
}

/** De cijfers van een advertentieset voor bij een aanbeveling. */
export function cijfersVoor(r: AdvertentiesetRegel): AanbevelingCijfers {
  return {
    besteed: r.nu.spend,
    cpa: r.nu.costPerResult,
    cpaVorige: r.vorige?.costPerResult ?? null,
    cpaDoel: r.cpaDoel,
    ctr: r.nu.ctr,
    frequentie: r.nu.frequency,
    budget: r.budget,
    campagneId: r.campagneId,
    ...(r.resultaat ? { resultaat: r.resultaat } : {}),
  };
}

/**
 * Waar een aanbeveling over gaat, voor de link naar Ads Manager: het item dat
 * de wijziging raakt, anders het item dat het model noemde. Een ID dat niet bij
 * deze advertentieset hoort, wordt de advertentieset zelf.
 */
export function itemVoor(
  a: Pick<Aanbeveling, "argumenten" | "itemId">,
  r: Pick<AdvertentiesetRegel, "id" | "campagneId" | "advertenties">
): { itemId: string; niveau: Niveau; campagneId: string } {
  const doel = a.argumenten?.entity_id;
  const id = doel !== undefined && doel !== null ? String(doel) : (a.itemId ?? r.id);
  if (id === r.campagneId) return { itemId: id, niveau: "campagne", campagneId: r.campagneId };
  if (r.advertenties.some((ad) => ad.id === id)) return { itemId: id, niveau: "advertentie", campagneId: r.campagneId };
  return { itemId: r.id, niveau: "advertentieset", campagneId: r.campagneId };
}

/* ---------------------------------------------------------- tekst -- */

const getal = (n: number, decimalen: number) =>
  new Intl.NumberFormat("nl-NL", { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen }).format(n);

/** "€ 1.234" vanaf 100 euro, anders "€ 4,17". */
export function euro(n: number): string {
  return `€ ${getal(n, Math.abs(n) >= 100 ? 0 : 2)}`;
}

function datum(iso: string): string {
  return new Date(`${iso}T12:00:00.000Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: "UTC" });
}

/** CPA tegenover het doel: "CPA € 4,17 (doel € 6,00, 31% eronder)". */
export function cpaTekst(m: DerivedMetrics, doel: number | null, exploitatie: string): string {
  if (m.costPerResult === null) return `geen resultaten (besteed ${euro(m.spend)})`;
  const cpa = `CPA ${euro(m.costPerResult)}`;
  if (doel === null) return `${cpa} (geen CPA-doel voor ${exploitatie})`;
  const verschil = Math.round(((m.costPerResult - doel) / doel) * 100);
  const richting = verschil === 0 ? "precies op het doel" : verschil < 0 ? `${-verschil}% eronder` : `${verschil}% erboven`;
  return `${cpa} (doel ${euro(doel)}, ${richting})`;
}

function cijfers(m: DerivedMetrics, doel: number | null, exploitatie: string): string {
  const delen = [
    `besteed ${euro(m.spend)}`,
    `${getal(m.results, 0)} resultaten`,
    cpaTekst(m, doel, exploitatie),
    m.ctr !== null ? `CTR ${getal(m.ctr, 2)}%` : null,
    m.frequency !== null ? `frequentie ${getal(m.frequency, 1)}` : null,
    m.cpm !== null ? `CPM ${euro(m.cpm)}` : null,
    m.roas !== null ? `ROAS ${getal(m.roas, 1)}` : null,
  ];
  return delen.filter(Boolean).join(", ");
}

function budgetTekst(b: Budget | null): string {
  if (!b) return "budget onbekend";
  const soort = b.soort === "dag" ? "dagbudget" : "looptijdbudget";
  return `${soort} ${euro(b.euro)} op de ${b.niveau} (ID ${b.entityId})`;
}

/** De tabel voor het model: per advertentieset de instellingen, de cijfers nu en daarvoor, en de advertenties. */
export function tabelTekst(selectie: Selectie, v: Vensters, minDagen: number, benchmarks: Benchmarks | null = null): string {
  const periode = (w: FetchWindow) => `${datum(w.from)} t/m ${datum(w.to)}`;
  const regels = [
    `CIJFERS PER ADVERTENTIESET, berekend zoals het Paid Ads-dashboard (attributievenster van het account).`,
    `"Nu" is ${periode(v.nu)}; "daarvoor" is ${periode(v.vorige)}. Alleen advertentiesets die aan staan en langer dan ${minDagen} dagen lopen. Bedragen in euro's; Meta rekent budgetten in centen.`,
    "",
  ];
  for (const { definitie, precies, vorigePrecies, sinds } of selectie.resultaten) {
    regels.push(`EIGEN RESULTAAT: ${definitieTekst(definitie)}`);
    const breder = `elke ${definitie.gebeurtenis} geteld, dus ook buiten de regel`;
    if (!precies && sinds) {
      regels.push(
        `Let op: de aangepaste conversie "${definitie.naam}" bestaat pas sinds ${datumTekst(sinds)}. Daarom is in deze periodes ${breder}; noem dat bij je oordeel.`
      );
    } else if (!precies) {
      regels.push(
        `Let op: de aangepaste conversie "${definitie.naam}" is niet gevonden in het account. Daarom is ${breder}; noem dat bij je oordeel.`
      );
    } else if (!vorigePrecies) {
      regels.push(
        `Let op: in de periode "daarvoor" bestond "${definitie.naam}" nog niet${sinds ? ` (aangemaakt op ${datumTekst(sinds)})` : ""}; daar is ${breder}. Vergelijk de CPA met die periode dus voorzichtig.`
      );
    }
    regels.push("");
  }
  for (const r of selectie.regels) {
    regels.push(`- ${r.naam} (advertentieset ${r.id})`);
    regels.push(`  campagne "${r.campagne}" (ID ${r.campagneId}), exploitatie ${r.exploitatie}, fase ${r.fase}`);
    if (r.resultaat) regels.push(`  resultaat: "${r.resultaat}" (de CPA is de kosten per "${r.resultaat}")`);
    if (r.team && r.cpaDoel !== null) regels.push(`  team: ${r.team} (CPA-doel ${euro(r.cpaDoel)})`);
    const bm = benchmarkVoor(benchmarks, r.exploitatie, r.fase, r.team);
    if (bm && benchmarks) regels.push(`  benchmark ${benchmarks.van} t/m ${benchmarks.tot}: ${benchmarkRegel(bm)}`);
    regels.push(
      `  ${r.dagenOnline} dagen online, ${budgetTekst(r.budget)}, biedstrategie ${r.biedstrategie ?? "onbekend"}, optimalisatie ${r.optimalisatie ?? "onbekend"}${r.totaalBesteed !== null ? `, totaal besteed ${euro(r.totaalBesteed)}` : ""}`
    );
    regels.push(`  nu: ${cijfers(r.nu, r.cpaDoel, r.exploitatie)}`);
    regels.push(`  daarvoor: ${r.vorige ? cijfers(r.vorige, r.cpaDoel, r.exploitatie) : "liep toen niet of nauwelijks"}`);
    if (r.advertenties.length) {
      regels.push(`  advertenties die aan staan (nu, grootste besteding eerst):`);
      for (const a of r.advertenties) {
        regels.push(`    - "${a.naam}" (ID ${a.id}${a.format ? `, ${a.format}` : ""}): ${cijfers(a.m, r.cpaDoel, r.exploitatie)}`);
      }
    }
    regels.push("");
  }
  if (selectie.start.length) {
    regels.push(`STARTCONTROLE: advertentiesets in de leerfase (${minDagen} dagen of korter). Alleen de levering; geen oordeel over de CPA.`);
    for (const r of selectie.start) {
      const pct = benutting(r);
      regels.push(`- ${r.naam} (advertentieset ${r.id})`);
      regels.push(
        `  campagne "${r.campagne}" (ID ${r.campagneId}), exploitatie ${r.exploitatie}, fase ${r.fase}${r.team ? `, team ${r.team}` : ""}`
      );
      regels.push(
        `  ${r.dagenOnline} dagen online, ${budgetTekst(r.budget)}; besteed ${euro(r.nu.spend)}${pct !== null ? ` (${pct}% van wat het budget in die dagen zou uitgeven)` : ""}, ${r.nu.results} resultaten${r.resultaat ? ` ("${r.resultaat}")` : ""}${r.nu.ctr !== null ? `, CTR ${r.nu.ctr.toFixed(2).replace(".", ",")}%` : ""}${r.nu.frequency !== null ? `, frequentie ${r.nu.frequency.toFixed(1).replace(".", ",")}` : ""}`
      );
    }
  }
  return regels.join("\n").trim();
}
