import type { MetaAdSetInstellingen } from "@/lib/paid-ads/connectors/meta";

import { controleerToolArgumenten } from "./analyse";
import { tijdKort, tijdLijst, tijdstip } from "./planning";

/**
 * Tijdelijk budget op `/yves/paid-ads`: het budget van een advertentieset voor
 * een periode op een ander bedrag, en daarna vanzelf terug. Meta kent dat
 * niet, dus PSV Tools onthoudt de periode; de cron
 * `/api/yves/paid-ads/planning/uitvoeren` (elke vijf minuten) zet het budget
 * aan het begin op het nieuwe bedrag en aan het eind terug.
 *
 * - Dagbudget: in de periode geeft Meta per dag het nieuwe bedrag uit.
 * - Looptijdbudget: in de periode is het totaal hoger (of lager), dus geeft
 *   Meta sneller (of langzamer) uit. Aan het eind gaat het totaal terug: er
 *   is daarna minder (of meer) over. Zo schuif je budget naar een periode
 *   met minder concurrentie, binnen hetzelfde totaal.
 *
 * Terugzetten gaat naar het budget van vlak voor de wijziging, en alleen als
 * niemand het intussen zelf aanpaste: dan blijft dat staan. Alleen voor een
 * budget op de advertentieset zelf, niet op de campagne. ("Verhogen" in de
 * namen hieronder is de eerste stap, ook bij verlagen.)
 *
 * Puur; opslag in `./opslag.ts` (bestand `planning.json`).
 */

export type BudgetStatus = "gepland" | "verhoogd" | "teruggezet" | "mislukt" | "geannuleerd" | "overgeslagen";

/** Een dagbudget of een looptijdbudget, op de advertentieset. */
export type BudgetSoort = "dag" | "looptijd";

export interface TijdelijkBudget {
  id: string;
  advertentiesetId: string;
  advertentieset: string;
  campagneId: string;
  campagne: string;
  /** Dag- of looptijdbudget; zonder (oudere planning) een dagbudget. */
  soort?: BudgetSoort;
  /** Budget in centen tijdens de periode. */
  budget: number;
  /** Begin en eind, zoals Meta het schrijft: "2026-12-20T09:00:00+0100". */
  van: string;
  tot: string;
  door: string;
  gemaakt: string;
  status: BudgetStatus;
  /** Budget in centen vlak voor de wijziging; daar gaat het na de periode naar terug. */
  oorspronkelijk?: number;
  verhoogdOp?: string;
  /** Wanneer het klaar is: teruggezet, mislukt, geannuleerd of overgeslagen. */
  afgehandeld?: string;
  /** Wat Meta teruggaf, of waarom iets niet doorging. */
  melding?: string;
  geannuleerdDoor?: string;
  /** Mislukte pogingen voor de huidige stap; na `MAX_POGINGEN` geeft hij het op. */
  pogingen?: number;
}

export const MAX_POGINGEN = 3;
/** Een begin tot zo lang geleden telt als "nu". */
const NU_MARGE_MS = 5 * 60_000;
const MIN_DUUR_MS = 60 * 60_000;
const MAX_DUUR_MS = 92 * 86_400_000;
const MAX_VOORUIT_MS = 366 * 86_400_000;
/** Een nieuw budget hoger dan zoveel keer het huidige is vermoedelijk een tikfout. */
const MAX_FACTOR = 10;
const MIN_CENTEN = 100;
const ZICHTBAAR_MS = 7 * 86_400_000;
const BEWAARD_MS = 60 * 86_400_000;

const LOPEND: BudgetStatus[] = ["gepland", "verhoogd"];

/** "€ 50" of "€ 52,50" uit centen. */
export function euroUitCenten(centen: number): string {
  const euro = centen / 100;
  return Number.isInteger(euro)
    ? `€ ${new Intl.NumberFormat("nl-NL").format(euro)}`
    : `€ ${new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(euro)}`;
}

export function soortVan(b: Pick<TijdelijkBudget, "soort">): BudgetSoort {
  return b.soort ?? "dag";
}

/** "dagbudget" of "looptijdbudget". */
export function soortNaam(soort: BudgetSoort): string {
  return soort === "dag" ? "dagbudget" : "looptijdbudget";
}

/** Het eigen budget van de advertentieset (dag of looptijd) in centen, of de reden dat er geen is. */
export function eigenBudget(inst: MetaAdSetInstellingen): { soort: BudgetSoort; centen: number } | { reden: string } {
  const dag = Number(inst.daily_budget);
  if (Number.isFinite(dag) && dag > 0) return { soort: "dag", centen: dag };
  const looptijd = Number(inst.lifetime_budget);
  if (Number.isFinite(looptijd) && looptijd > 0) return { soort: "looptijd", centen: looptijd };
  return { reden: "Het budget staat op de campagne, niet op de advertentieset." };
}

/** Het huidige budget van deze soort, of `null` als het er niet (meer) is. */
export function huidigBudget(inst: MetaAdSetInstellingen, soort: BudgetSoort): number | null {
  const n = Number(soort === "dag" ? inst.daily_budget : inst.lifetime_budget);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Mag deze periode? `null` als het mag, anders de reden. */
export function controleerPeriode(van: string, tot: string, nu: Date): string | null {
  const v = tijdstip(van);
  const t = tijdstip(tot);
  if (v === null || t === null) return "Kies een bestaand begin en eind.";
  if (v < nu.getTime() - NU_MARGE_MS) return "Het begin ligt in het verleden. Kies nu of later.";
  if (v > nu.getTime() + MAX_VOORUIT_MS) return "Kies een begin binnen een jaar.";
  if (t < v + MIN_DUUR_MS) return "Het eind moet minstens een uur na het begin liggen.";
  if (t > v + MAX_DUUR_MS) return "Een periode duurt hoogstens drie maanden.";
  return null;
}

/** Mag dit budget? `null` als het mag, anders de reden. */
export function controleerBedrag(centen: number, huidig: number, soort: BudgetSoort = "dag"): string | null {
  const naam = soortNaam(soort);
  if (!Number.isInteger(centen) || centen < MIN_CENTEN) return `Kies een ${naam} van minstens € 1.`;
  if (centen === huidig) return `Dit is al het ${naam} (${euroUitCenten(huidig)}).`;
  if (centen > huidig * MAX_FACTOR) {
    return `Meer dan ${MAX_FACTOR} keer het huidige ${naam} (${euroUitCenten(huidig)}) gaat niet via de planning. Klopt het bedrag? Doe het dan in Ads Manager.`;
  }
  return null;
}

/** Heeft deze advertentieset al een tijdelijk budget dat deze periode raakt? */
export function overlapt(budgetten: TijdelijkBudget[], advertentiesetId: string, van: string, tot: string): TijdelijkBudget | null {
  const v = tijdstip(van) ?? 0;
  const t = tijdstip(tot) ?? 0;
  return (
    budgetten.find(
      (b) =>
        b.advertentiesetId === advertentiesetId &&
        LOPEND.includes(b.status) &&
        (tijdstip(b.van) ?? 0) < t &&
        v < (tijdstip(b.tot) ?? 0)
    ) ?? null
  );
}

/** Wat de cron nu moet doen: verhogen (begin voorbij) en terugzetten (eind voorbij). Oudste eerst. */
export function budgetAanDeBeurt(budgetten: TijdelijkBudget[], nu: Date): { verhogen: TijdelijkBudget[]; terugzetten: TijdelijkBudget[] } {
  const n = nu.getTime();
  const op = (k: "van" | "tot") => (a: TijdelijkBudget, b: TijdelijkBudget) => (tijdstip(a[k]) ?? 0) - (tijdstip(b[k]) ?? 0);
  return {
    verhogen: budgetten.filter((b) => b.status === "gepland" && (tijdstip(b.van) ?? Infinity) <= n).sort(op("van")),
    terugzetten: budgetten.filter((b) => b.status === "verhoogd" && (tijdstip(b.tot) ?? Infinity) <= n).sort(op("tot")),
  };
}

/**
 * Moet het budget terug, en waarnaartoe? Niet als iemand het intussen zelf
 * aanpaste. Bij een looptijdbudget ook niet als er al meer is uitgegeven dan
 * het oude totaal (`besteed`, in centen): terugzetten zou de set stilleggen.
 */
export function beslisTerugzetten(
  b: TijdelijkBudget,
  huidig: number | null,
  besteed: number | null = null
): { naar: number } | { reden: string } {
  const naam = soortNaam(soortVan(b));
  if (b.oorspronkelijk === undefined) return { reden: `Het oorspronkelijke ${naam} is onbekend; zet het zelf terug in Ads Manager.` };
  if (huidig !== null && huidig !== b.budget) {
    return {
      reden: `Het ${naam} is intussen aangepast naar ${euroUitCenten(huidig)}; dat blijft staan. Niet teruggezet naar ${euroUitCenten(b.oorspronkelijk)}.`,
    };
  }
  if (soortVan(b) === "looptijd" && besteed !== null && besteed >= b.oorspronkelijk) {
    return {
      reden: `Er is al ${euroUitCenten(besteed)} uitgegeven, meer dan het oude looptijdbudget van ${euroUitCenten(b.oorspronkelijk)}: terugzetten zou de advertentieset stilleggen. Pas het zelf aan in Ads Manager.`,
    };
  }
  return { naar: b.oorspronkelijk };
}

function vervang(budgetten: TijdelijkBudget[], id: string, wijzig: (b: TijdelijkBudget) => TijdelijkBudget | null): TijdelijkBudget[] | null {
  const i = budgetten.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const nieuw = wijzig(budgetten[i]);
  if (!nieuw) return null;
  const uit = [...budgetten];
  uit[i] = nieuw;
  return uit;
}

/**
 * Na een poging om te verhogen. `fout` is iets dat de volgende ronde kan
 * lukken (Meta niet bereikbaar): dan nog eens, tot `MAX_POGINGEN` en zolang de
 * periode loopt. `mislukt` en `overgeslagen` zijn meteen klaar.
 */
export function naVerhogen(
  budgetten: TijdelijkBudget[],
  id: string,
  uitkomst:
    | { status: "verhoogd"; melding: string; oorspronkelijk: number }
    | { status: "overgeslagen" | "mislukt" | "fout"; melding: string },
  nu: Date
): TijdelijkBudget[] | null {
  return vervang(budgetten, id, (b) => {
    if (b.status !== "gepland") return null;
    if (uitkomst.status === "verhoogd") {
      return { ...b, status: "verhoogd", oorspronkelijk: uitkomst.oorspronkelijk, verhoogdOp: nu.toISOString(), melding: uitkomst.melding, pogingen: 0 };
    }
    const pogingen = (b.pogingen ?? 0) + (uitkomst.status === "fout" ? 1 : 0);
    const opnieuw = uitkomst.status === "fout" && pogingen < MAX_POGINGEN && (tijdstip(b.tot) ?? 0) > nu.getTime();
    if (opnieuw) return { ...b, melding: uitkomst.melding, pogingen };
    const status = uitkomst.status === "overgeslagen" ? "overgeslagen" : "mislukt";
    return { ...b, status, melding: uitkomst.melding, pogingen, afgehandeld: nu.toISOString() };
  });
}

/** Na een poging om terug te zetten (of het besluit om het niet te doen). */
export function naTerugzetten(
  budgetten: TijdelijkBudget[],
  id: string,
  uitkomst: { status: "teruggezet" | "overgeslagen" | "fout"; melding: string },
  nu: Date
): TijdelijkBudget[] | null {
  return vervang(budgetten, id, (b) => {
    if (b.status !== "verhoogd") return null;
    if (uitkomst.status !== "fout") return { ...b, status: uitkomst.status, melding: uitkomst.melding, afgehandeld: nu.toISOString() };
    const pogingen = (b.pogingen ?? 0) + 1;
    return pogingen >= MAX_POGINGEN
      ? {
          ...b,
          status: "mislukt",
          pogingen,
          afgehandeld: nu.toISOString(),
          melding: `Terugzetten lukte niet: ${uitkomst.melding} Zet het ${soortNaam(soortVan(b))} zelf terug naar ${euroUitCenten(b.oorspronkelijk ?? 0)} in Ads Manager.`,
        }
      : { ...b, melding: uitkomst.melding, pogingen };
  });
}

/**
 * Annuleren: een tijdelijk budget dat nog niet begon, gaat niet door; een
 * budget dat loopt, gaat bij de volgende ronde terug (het eind wordt nu).
 */
export function annuleerBudget(budgetten: TijdelijkBudget[], id: string, door: string, nu: Date): TijdelijkBudget[] | null {
  return vervang(budgetten, id, (b) => {
    if (b.status === "gepland") return { ...b, status: "geannuleerd", geannuleerdDoor: door, afgehandeld: nu.toISOString() };
    if (b.status === "verhoogd") return { ...b, tot: nu.toISOString(), geannuleerdDoor: door };
    return null;
  });
}

/**
 * Voor de pagina: wat gepland staat of loopt, en wat de afgelopen week
 * mislukte (dan moet iemand het budget zelf terugzetten). Wat lukte, staat in
 * het logboek.
 */
export function zichtbareBudgetten(budgetten: TijdelijkBudget[], nu: Date): { lopend: TijdelijkBudget[]; mislukt: TijdelijkBudget[] } {
  return {
    lopend: budgetten.filter((b) => LOPEND.includes(b.status)).sort((a, b) => (tijdstip(a.van) ?? 0) - (tijdstip(b.van) ?? 0)),
    mislukt: budgetten
      .filter((b) => b.status === "mislukt" && nu.getTime() - (Date.parse(b.afgehandeld ?? b.gemaakt) || 0) < ZICHTBAAR_MS)
      .sort((a, b) => (b.afgehandeld ?? "").localeCompare(a.afgehandeld ?? "")),
  };
}

/** Houdt wat gepland staat of loopt, en wat korter dan 60 dagen klaar is. */
export function opschonenBudgetten(budgetten: TijdelijkBudget[], nu: Date): TijdelijkBudget[] {
  return budgetten.filter(
    (b) => LOPEND.includes(b.status) || nu.getTime() - (Date.parse(b.afgehandeld ?? b.gemaakt) || 0) < BEWAARD_MS
  );
}

/** De argumenten voor `ads_update_entity`, langs de harde grens van de knop. Budget in centen. */
export function budgetArgumenten(
  id: string,
  centen: number,
  schema: Record<string, unknown> | null,
  soort: BudgetSoort = "dag"
): { ok: true; argumenten: Record<string, unknown> } | { ok: false; reden: string } {
  const velden = soort === "dag" ? { daily_budget: centen } : { lifetime_budget: centen };
  const props = (schema?.properties ?? {}) as Record<string, { type?: unknown } | undefined>;
  const args = { entity_id: id, fields: props.fields?.type === "string" ? JSON.stringify(velden) : velden };
  return controleerToolArgumenten(JSON.stringify(args));
}

/** "20 dec 09:00 – 24 dec 23:59", voor de lijsten. */
export function periodeKort(b: Pick<TijdelijkBudget, "van" | "tot">): string {
  const van = tijdstip(b.van);
  const tot = tijdstip(b.tot);
  return `${van === null ? b.van : tijdLijst(van)} – ${tot === null ? b.tot : tijdLijst(tot)}`;
}

/** "€ 50 → € 100 per dag, 20 december 09:00 t/m 24 december 23:59", of "… looptijdbudget, …". */
export function periodeTekst(
  b: Pick<TijdelijkBudget, "budget" | "van" | "tot" | "oorspronkelijk" | "soort">,
  huidig?: number | null
): string {
  const van = tijdstip(b.van);
  const tot = tijdstip(b.tot);
  const oud = b.oorspronkelijk ?? huidig ?? null;
  const bedrag = oud !== null ? `${euroUitCenten(oud)} → ${euroUitCenten(b.budget)}` : euroUitCenten(b.budget);
  const per = soortVan(b) === "dag" ? "per dag" : "looptijdbudget";
  return `${bedrag} ${per}, ${van === null ? b.van : tijdKort(van)} t/m ${tot === null ? b.tot : tijdKort(tot)}`;
}
