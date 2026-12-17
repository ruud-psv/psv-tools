import type { CampaignContext } from "@/lib/paid-ads/connectors/meta";
import type { FetchWindow } from "@/lib/paid-ads/connectors/types";
import { teamDoelVoor, type CpaTeamDoel } from "@/lib/paid-ads/cpa-doelen";
import { derive, sumMetrics } from "@/lib/paid-ads/derive";
import { definitieVoor, type ResultaatDefinitie } from "@/lib/paid-ads/resultaten";
import type { PaidAdsAdSet, PaidPhase } from "@/lib/paid-ads/types";

/**
 * Benchmarks van het eigen account voor de Paid Ads-assistent: per
 * exploitatie en fase (bij Ticketing conversie ook per team) wat het account
 * de laatste 90 dagen haalde. Zo vergelijkt de assistent een advertentieset
 * alleen met zijn eigen soort: nooit FANclub met Kaartverkoop, of conversie
 * met verkeer. Een benchmark is wat het account gewoonlijk haalt; het
 * CPA-doel is wat het moet halen.
 *
 * Puur; ophalen en bewaren in `./benchmarks-ophalen.ts`.
 */

export const BENCHMARK_DAGEN = 90;
/** Een advertentieset telt mee in de spreiding van de CPA vanaf dit bedrag en minstens één resultaat. */
const MIN_BESTEED = 50;
/** Zoveel advertentiesets moeten er zijn voor een spreiding. */
const MIN_VOOR_SPREIDING = 4;

export interface Benchmark {
  exploitatie: string;
  fase: PaidPhase;
  /** Bij een CPA-doel per team (Ticketing conversie): het team. */
  team: string | null;
  /** Een eigen resultaat (zoals "Tours | bestel nu"); `null` voor de standaard. */
  resultaat: string | null;
  advertentiesets: number;
  besteed: number;
  resultaten: number;
  cpa: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cvr: number | null;
  frequentie: number | null;
  roas: number | null;
  /** CPA van de advertentiesets: beste kwart (p25), mediaan en slechtste kwart (p75). */
  cpaSpreiding: { goed: number; mediaan: number; slecht: number } | null;
}

export interface Benchmarks {
  van: string;
  tot: string;
  gemaakt: string;
  groepen: Benchmark[];
}

/** Lineair tussen twee waarden; `lijst` is oplopend. */
function percentiel(lijst: number[], p: number): number {
  const i = (lijst.length - 1) * p;
  const onder = Math.floor(i);
  const boven = Math.ceil(i);
  return lijst[onder] + (lijst[boven] - lijst[onder]) * (i - onder);
}

const rond = (n: number | null, d = 2) => (n === null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);

/** Bij welke groep een advertentieset hoort. */
export function groepVan(
  exploitatie: string,
  fase: PaidPhase,
  namen: string[],
  teamDoelen: CpaTeamDoel[]
): { exploitatie: string; fase: PaidPhase; team: string | null } {
  return { exploitatie, fase, team: teamDoelVoor(exploitatie, fase, namen, teamDoelen)?.team ?? null };
}

export function berekenBenchmarks(input: {
  adSets: PaidAdsAdSet[];
  context: Map<string, CampaignContext>;
  venster: FetchWindow;
  nu: Date;
  teamDoelen: CpaTeamDoel[];
  definities: ResultaatDefinitie[];
}): Benchmarks {
  const groepen = new Map<string, { sleutel: ReturnType<typeof groepVan>; sets: PaidAdsAdSet[] }>();
  for (const set of input.adSets) {
    const ctx = input.context.get(set.campaignId);
    const sleutel = groepVan(ctx?.businessUnit ?? "Onbekend", set.phase, [ctx?.name ?? "", set.name], input.teamDoelen);
    const id = `${sleutel.exploitatie}|${sleutel.fase}|${sleutel.team ?? ""}`;
    const groep = groepen.get(id) ?? { sleutel, sets: [] };
    groep.sets.push(set);
    groepen.set(id, groep);
  }

  const uit: Benchmark[] = [];
  for (const { sleutel, sets } of groepen.values()) {
    const m = derive(sumMetrics(sets));
    if (m.spend <= 0) continue;
    const cpas = sets
      .filter((s) => s.metrics.spend >= MIN_BESTEED && s.metrics.results > 0)
      .map((s) => s.metrics.spend / s.metrics.results)
      .sort((a, b) => a - b);
    uit.push({
      ...sleutel,
      resultaat: definitieVoor(sleutel.exploitatie, sleutel.fase, input.definities)?.naam ?? null,
      advertentiesets: sets.length,
      besteed: rond(m.spend) ?? 0,
      resultaten: m.results,
      cpa: rond(m.costPerResult),
      ctr: rond(m.ctr),
      cpc: rond(m.cpc),
      cpm: rond(m.cpm),
      cvr: rond(m.cvr),
      frequentie: rond(m.frequency),
      roas: rond(m.roas),
      cpaSpreiding:
        cpas.length >= MIN_VOOR_SPREIDING
          ? { goed: rond(percentiel(cpas, 0.25)) ?? 0, mediaan: rond(percentiel(cpas, 0.5)) ?? 0, slecht: rond(percentiel(cpas, 0.75)) ?? 0 }
          : null,
    });
  }
  uit.sort(
    (a, b) =>
      a.exploitatie.localeCompare(b.exploitatie, "nl") || a.fase.localeCompare(b.fase) || (a.team ?? "").localeCompare(b.team ?? "", "nl")
  );
  return { van: input.venster.from, tot: input.venster.to, gemaakt: input.nu.toISOString(), groepen: uit };
}

/** De benchmark voor een advertentieset, of `null` als er geen is. */
export function benchmarkVoor(b: Benchmarks | null, exploitatie: string, fase: PaidPhase, team: string | null): Benchmark | null {
  return b?.groepen.find((g) => g.exploitatie === exploitatie && g.fase === fase && g.team === team) ?? null;
}

const euro = (n: number, d = 2) =>
  `€ ${new Intl.NumberFormat("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n)}`;
const getal = (n: number, d = 2) => new Intl.NumberFormat("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

/** De naam van een groep: "Ticketing · conversie · PSV Vrouwen". */
export function groepNaam(g: Pick<Benchmark, "exploitatie" | "fase" | "team">): string {
  return [g.exploitatie, g.fase, g.team].filter(Boolean).join(" · ");
}

/** Eén benchmark op één regel, voor het model. */
export function benchmarkRegel(g: Benchmark): string {
  const delen = [
    g.cpa !== null ? `CPA ${euro(g.cpa)}${g.resultaat ? ` (per "${g.resultaat}")` : ""}` : "geen resultaten",
    g.cpaSpreiding
      ? `CPA per advertentieset: beste kwart ≤ ${euro(g.cpaSpreiding.goed)}, mediaan ${euro(g.cpaSpreiding.mediaan)}, slechtste kwart ≥ ${euro(g.cpaSpreiding.slecht)}`
      : null,
    g.ctr !== null ? `CTR ${getal(g.ctr)}%` : null,
    g.cpc !== null ? `CPC ${euro(g.cpc)}` : null,
    g.cpm !== null ? `CPM ${euro(g.cpm)}` : null,
    g.cvr !== null ? `conversie ${getal(g.cvr)}%` : null,
    g.frequentie !== null ? `frequentie ${getal(g.frequentie, 1)}` : null,
    g.roas !== null ? `ROAS ${getal(g.roas)}` : null,
    `${g.advertentiesets} advertentiesets, besteed ${euro(g.besteed, 0)}`,
  ].filter(Boolean);
  return `${groepNaam(g)}: ${delen.join(", ")}`;
}

/** Alle benchmarks (of een deel), met de periode erboven. */
export function benchmarksTekst(b: Benchmarks | null, filter: (g: Benchmark) => boolean = () => true): string {
  if (!b) return "Er zijn nog geen benchmarks berekend.";
  const groepen = b.groepen.filter(filter);
  if (!groepen.length) return "Geen benchmarks voor deze advertentiesets.";
  return [
    `Benchmarks van het eigen account, ${b.van} t/m ${b.tot} (Meta, attributievenster van het account). Vergelijk alleen binnen dezelfde exploitatie, fase en team:`,
    ...groepen.map((g) => `- ${benchmarkRegel(g)}`),
  ].join("\n");
}
