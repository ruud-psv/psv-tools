/**
 * De cijfers van de memberships: hoeveel leden er zijn, wie erbij komt, wie
 * verlengt en wie stopt. Per groep (`groups.ts`), uit de bewaarde periodes
 * (`data.ts`). Puur: geen opslag en geen netwerk.
 *
 * Definities (ook in `docs/memberships.md`):
 *
 * - **Lid op een dag**: iemand met een periode waarin die dag valt. Iemand met
 *   twee periodes tegelijk telt één keer.
 * - **Nieuw**: de eerste periode ooit van iemand in deze groep.
 * - **Verlengd**: een volgende periode die begint uiterlijk `GRACE_DAYS` na het
 *   einde van de vorige. Ook een verlenging die eerder ingaat, telt.
 * - **Gestopt**: `GRACE_DAYS` na het einde nog geen nieuwe periode.
 * - **Nog open**: verlopen, maar de `GRACE_DAYS` zijn nog niet om.
 * - **Terug**: een nieuwe periode na een onderbreking van meer dan `GRACE_DAYS`.
 * - **Gratis**: een periode van €0, zoals de omzetting bij de start van Mijn PSV+.
 *
 * Wie halverwege een periode wisselt van variant (binnen een groep), is geen
 * verlenging: die telt nergens als gebeurtenis, alleen als lid.
 */

import { dayNumber, dayString, type MembershipData, type MembershipRow } from "./data";
import { groupOf, MEMBERSHIP_GROUPS } from "./groups";

/** Hoe lang na het einde een nieuwe periode nog als verlenging telt. */
export const GRACE_DAYS = 60;

/**
 * Een volgende periode die meer dan zoveel dagen vóór het einde van de vorige
 * begint, is een wissel van variant en geen verlenging.
 */
const SWITCH_WINDOW_DAYS = 120;

/** Een periode die langer doorloopt dan dit na vandaag, is een kaart zonder einde (zoals de Club Card). */
const OPEN_ENDED_DAYS = 5 * 365;

/** Hoeveel maanden vooruit we laten zien wat er verloopt. */
const UPCOMING_MONTHS = 6;

export interface Outcomes {
  verlengd: number;
  gestopt: number;
  open: number;
}

export interface MonthPoint {
  /** `YYYY-MM`. */
  month: string;
  /** Leden op de laatste dag van de maand; in de lopende maand vandaag. */
  active: number;
  /** Waarvan met een betaalde periode. */
  activePaid: number;
  nieuw: number;
  nieuwPaid: number;
  terug: number;
  verlengd: number;
  /** Periodes die deze maand afliepen, en wat er daarna gebeurde. */
  einde: Outcomes;
  /** Waarvan betaalde periodes; de rest was gratis. Ontbreekt in een samenvatting van vóór 16 december 2026. */
  eindePaid?: Outcomes;
}

export interface SeasonPoint {
  /** "2025/26". */
  season: string;
  /** `YYYY-MM-DD` van 1 juli. */
  start: string;
  /** Het seizoen loopt nog: de cijfers zijn tot vandaag. */
  partial: boolean;
  /** Iedereen die in het seizoen ergens lid was. */
  members: number;
  nieuw: number;
  terug: number;
  /** Periodes die in dit seizoen afliepen. */
  einde: Outcomes;
  /** Verlengd van wat afliep en beslist is; `null` als er niets afliep. */
  renewalRate: number | null;
}

export interface RenewalStats extends Outcomes {
  rate: number | null;
}

export interface MembershipKpis {
  active: number;
  activePaid: number;
  activeFree: number;
  /** Leden 30 dagen en een jaar geleden; `null` als de data dan nog niet begon. */
  active30: number | null;
  activeYear: number | null;
  /** Nieuw of terug in de afgelopen 30 dagen. */
  nieuw30: number;
  /** Periodes die in de afgelopen 365 dagen afliepen. */
  renewal12: RenewalStats;
  /** Idem, uitgesplitst naar of de afgelopen periode betaald of gratis was. */
  renewal12Paid: RenewalStats;
  renewal12Free: RenewalStats;
  /** Leden van wie de periode binnen 30 of 90 dagen afloopt, zonder dat er al een volgende klaarstaat. */
  expiring30: number;
  expiring90: number;
}

export interface MembershipGroupSummary {
  id: string;
  name: string;
  description: string | null;
  /** De producten in deze groep, met hun leden vandaag. */
  products: { productId: string; name: string; active: number; periods: number }[];
  /** De meeste leden hebben een kaart zonder einde: verlengen zegt dan weinig. */
  openEnded: boolean;
  periods: number;
  firstDay: string | null;
  kpis: MembershipKpis;
  months: MonthPoint[];
  seasons: SeasonPoint[];
  /** Per maand vanaf nu: hoeveel leden aflopen zonder dat er al een verlenging klaarstaat. */
  upcoming: { month: string; count: number }[];
}

export interface MembershipSummary {
  builtAt: string;
  today: string;
  graceDays: number;
  rows: number;
  groups: MembershipGroupSummary[];
}

interface Period {
  product: number;
  owner: string;
  start: number;
  end: number;
  paid: boolean;
}

function monthOf(day: number): string {
  return dayString(day).slice(0, 7);
}

/** De laatste dag van de maand `YYYY-MM`, als dagnummer. */
function monthEnd(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return Math.round(Date.UTC(y, m, 0) / 86_400_000);
}

function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Het seizoen (vanaf 1 juli) waarin een dag valt, als beginjaar. */
function seasonYear(day: number): number {
  const [y, m] = dayString(day).split("-").map(Number);
  return m >= 7 ? y : y - 1;
}

function seasonLabel(year: number): string {
  return `${year}/${String((year + 1) % 100).padStart(2, "0")}`;
}

function emptyOutcomes(): Outcomes {
  return { verlengd: 0, gestopt: 0, open: 0 };
}

function rate(o: Outcomes): number | null {
  const decided = o.verlengd + o.gestopt;
  return decided > 0 ? o.verlengd / decided : null;
}

/** Aaneengesloten stukken waarin iemand lid is; overlap en aansluitende periodes samen. */
function coverage(periods: readonly Period[]): [number, number][] {
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  const merged: [number, number][] = [];
  for (const p of sorted) {
    const last = merged[merged.length - 1];
    if (last && p.start <= last[1] + 1) last[1] = Math.max(last[1], p.end);
    else merged.push([p.start, p.end]);
  }
  return merged;
}

/** Telt per gevraagde dag hoeveel stukken erover lopen, met een veegbeweging over begin en einde. */
function countAt(intervals: readonly [number, number][], days: readonly number[]): number[] {
  const deltas = new Map<number, number>();
  for (const [s, e] of intervals) {
    deltas.set(s, (deltas.get(s) ?? 0) + 1);
    deltas.set(e + 1, (deltas.get(e + 1) ?? 0) - 1);
  }
  const keys = [...deltas.keys()].sort((a, b) => a - b);
  const order = days.map((day, i) => [day, i] as const).sort((a, b) => a[0] - b[0]);
  const result = new Array<number>(days.length).fill(0);
  let k = 0;
  let running = 0;
  for (const [day, i] of order) {
    while (k < keys.length && keys[k] <= day) running += deltas.get(keys[k++])!;
    result[i] = running;
  }
  return result;
}

interface Bucket {
  nieuw: number;
  nieuwPaid: number;
  terug: number;
  verlengd: number;
  einde: Outcomes;
  eindePaid: Outcomes;
}

function emptyBucket(): Bucket {
  return { nieuw: 0, nieuwPaid: 0, terug: 0, verlengd: 0, einde: emptyOutcomes(), eindePaid: emptyOutcomes() };
}

function bucket(map: Map<string | number, Bucket>, key: string | number): Bucket {
  let b = map.get(key);
  if (!b) map.set(key, (b = emptyBucket()));
  return b;
}

/** De cijfers van één groep. `periods` zijn alle periodes van de producten in die groep. */
export function analyzeGroup(periods: readonly Period[], today: number): Omit<MembershipGroupSummary, "id" | "name" | "description" | "products"> {
  const byOwner = new Map<string, Period[]>();
  for (const p of periods) {
    let list = byOwner.get(p.owner);
    if (!list) byOwner.set(p.owner, (list = []));
    list.push(p);
  }

  const months = new Map<string | number, Bucket>();
  const seasons = new Map<string | number, Bucket>();
  const seasonMembers = new Map<number, number>();
  const upcoming = new Map<string, number>();
  const renewal12 = emptyOutcomes();
  const renewal12Paid = emptyOutcomes();
  const renewal12Free = emptyOutcomes();
  const allCoverage: [number, number][] = [];
  const paidCoverage: [number, number][] = [];
  let nieuw30 = 0;
  let expiring30 = 0;
  let expiring90 = 0;
  let firstDay = Infinity;
  let openEndedNow = 0;
  let runningNow = 0;

  const start = (kind: "nieuw" | "terug" | "verlengd", p: Period) => {
    if (p.start > today) return;
    for (const b of [bucket(months, monthOf(p.start)), bucket(seasons, seasonYear(p.start))]) {
      b[kind]++;
      if (kind === "nieuw" && p.paid) b.nieuwPaid++;
    }
    if ((kind === "nieuw" || kind === "terug") && p.start > today - 30) nieuw30++;
  };

  const ended = (end: number, paid: boolean, outcome: keyof Outcomes) => {
    if (end >= today) return;
    const month = bucket(months, monthOf(end));
    month.einde[outcome]++;
    if (paid) month.eindePaid[outcome]++;
    bucket(seasons, seasonYear(end)).einde[outcome]++;
    if (end > today - 365) {
      renewal12[outcome]++;
      (paid ? renewal12Paid : renewal12Free)[outcome]++;
    }
  };

  for (const list of byOwner.values()) {
    list.sort((a, b) => a.start - b.start || b.end - a.end);
    let maxEnd: number | null = null;
    let maxEndPaid = false;

    for (const p of list) {
      firstDay = Math.min(firstDay, p.start);
      if (maxEnd === null) {
        start("nieuw", p);
      } else if (p.end <= maxEnd) {
        continue;
      } else if (p.start <= maxEnd + 1 + GRACE_DAYS) {
        if (p.start >= maxEnd - SWITCH_WINDOW_DAYS) {
          ended(maxEnd, maxEndPaid, "verlengd");
          start("verlengd", p);
        }
      } else {
        ended(maxEnd, maxEndPaid, "gestopt");
        start("terug", p);
      }
      maxEnd = p.end;
      maxEndPaid = p.paid;
    }

    if (maxEnd !== null) {
      if (maxEnd < today) {
        ended(maxEnd, maxEndPaid, maxEnd + GRACE_DAYS < today ? "gestopt" : "open");
      } else if (maxEnd <= today + OPEN_ENDED_DAYS) {
        if (maxEnd <= today + 30) expiring30++;
        if (maxEnd <= today + 90) expiring90++;
        const month = monthOf(maxEnd);
        upcoming.set(month, (upcoming.get(month) ?? 0) + 1);
      }
    }

    const all = coverage(list);
    allCoverage.push(...all);
    paidCoverage.push(...coverage(list.filter((p) => p.paid)));

    // Per seizoen: was deze persoon er ergens in lid (tot vandaag)?
    const seen = new Set<number>();
    for (const [s, e] of all) {
      if (s > today) continue;
      const last = Math.min(e, today);
      for (let y = seasonYear(s); y <= seasonYear(last); y++) seen.add(y);
    }
    for (const y of seen) seasonMembers.set(y, (seasonMembers.get(y) ?? 0) + 1);

    // Loopt het lidmaatschap van vandaag (bijna) eindeloos door?
    const current = list.filter((p) => p.start <= today && p.end >= today);
    if (current.length) {
      runningNow++;
      if (current.some((p) => p.end > today + OPEN_ENDED_DAYS)) openEndedNow++;
    }
  }

  // Maanden van de eerste periode tot en met de lopende maand.
  const monthKeys: string[] = [];
  if (Number.isFinite(firstDay) && firstDay <= today) {
    for (let m = monthOf(firstDay); m <= monthOf(today); m = nextMonth(m)) monthKeys.push(m);
  }
  const sampleDays = monthKeys.map((m) => Math.min(monthEnd(m), today));
  const extraDays = [today, today - 30, today - 365];
  const allCounts = countAt(allCoverage, [...sampleDays, ...extraDays]);
  const paidCounts = countAt(paidCoverage, [...sampleDays, ...extraDays]);
  const n = sampleDays.length;

  const monthPoints: MonthPoint[] = monthKeys.map((month, i) => {
    const b = months.get(month) ?? emptyBucket();
    return {
      month,
      active: allCounts[i],
      activePaid: paidCounts[i],
      nieuw: b.nieuw,
      nieuwPaid: b.nieuwPaid,
      terug: b.terug,
      verlengd: b.verlengd,
      einde: b.einde,
      eindePaid: b.eindePaid,
    };
  });

  const seasonPoints: SeasonPoint[] = [];
  if (Number.isFinite(firstDay) && firstDay <= today) {
    const thisSeason = seasonYear(today);
    for (let y = seasonYear(firstDay); y <= thisSeason; y++) {
      const b = seasons.get(y) ?? emptyBucket();
      seasonPoints.push({
        season: seasonLabel(y),
        start: `${y}-07-01`,
        partial: y === thisSeason,
        members: seasonMembers.get(y) ?? 0,
        nieuw: b.nieuw,
        terug: b.terug,
        einde: b.einde,
        renewalRate: rate(b.einde),
      });
    }
  }

  const upcomingList: { month: string; count: number }[] = [];
  for (let m = monthOf(today), i = 0; i < UPCOMING_MONTHS; m = nextMonth(m), i++) {
    upcomingList.push({ month: m, count: upcoming.get(m) ?? 0 });
  }

  const active = allCounts[n];
  const activePaid = paidCounts[n];
  return {
    openEnded: runningNow > 0 && openEndedNow / runningNow > 0.5,
    periods: periods.length,
    firstDay: Number.isFinite(firstDay) ? dayString(firstDay) : null,
    kpis: {
      active,
      activePaid,
      activeFree: active - activePaid,
      active30: firstDay <= today - 30 ? allCounts[n + 1] : null,
      activeYear: firstDay <= today - 365 ? allCounts[n + 2] : null,
      nieuw30,
      renewal12: { ...renewal12, rate: rate(renewal12) },
      renewal12Paid: { ...renewal12Paid, rate: rate(renewal12Paid) },
      renewal12Free: { ...renewal12Free, rate: rate(renewal12Free) },
      expiring30,
      expiring90,
    },
    months: monthPoints,
    seasons: seasonPoints,
    upcoming: upcomingList,
  };
}

function toPeriod(row: MembershipRow): Period {
  return { product: row[0], owner: row[1], start: row[2], end: row[3], paid: row[4] > 0 };
}

/** Alle groepen met data, de vaste groepen eerst en daarna de rest op aantal leden. */
export function buildMembershipSummary(data: MembershipData, todayIso: string, builtAt = new Date().toISOString()): MembershipSummary {
  const today = dayNumber(todayIso);
  if (today === null) throw new Error(`Onleesbare datum: ${todayIso}`);

  // Producten per groep.
  const groupOfProduct: { id: string; name: string; description: string | null }[] = data.productIds.map((productId) =>
    groupOf(productId, data.products[productId]?.name ?? "")
  );
  const periodsByGroup = new Map<string, Period[]>();
  for (const row of Object.values(data.rows)) {
    const group = groupOfProduct[row[0]];
    if (!group) continue;
    let list = periodsByGroup.get(group.id);
    if (!list) periodsByGroup.set(group.id, (list = []));
    list.push(toPeriod(row));
  }

  const fixed = MEMBERSHIP_GROUPS.map((g) => g.id);
  const groups: MembershipGroupSummary[] = [];
  for (const [id, periods] of periodsByGroup) {
    const meta = groupOfProduct.find((g) => g.id === id)!;
    const analysis = analyzeGroup(periods, today);
    // Een los product zonder leden nu of een jaar geleden (een naamloos product
    // uit 2014 met één periode) krijgt geen eigen knop. De vaste groepen blijven,
    // ook als ze historisch zijn (Phoxy Club, FC PSV).
    if (!fixed.includes(id) && analysis.kpis.active === 0 && analysis.kpis.activeYear === 0) continue;
    const productStats = new Map<number, { owners: Set<string>; periods: number }>();
    for (const p of periods) {
      let s = productStats.get(p.product);
      if (!s) productStats.set(p.product, (s = { owners: new Set(), periods: 0 }));
      s.periods++;
      if (p.start <= today && p.end >= today) s.owners.add(p.owner);
    }
    groups.push({
      id,
      name: meta.name,
      description: meta.description,
      products: [...productStats.entries()]
        .map(([index, s]) => ({
          productId: data.productIds[index],
          name: data.products[data.productIds[index]]?.name ?? "Onbekend",
          active: s.owners.size,
          periods: s.periods,
        }))
        .sort((a, b) => b.active - a.active || b.periods - a.periods),
      ...analysis,
    });
  }

  groups.sort((a, b) => {
    const ia = fixed.indexOf(a.id);
    const ib = fixed.indexOf(b.id);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
    return b.kpis.active - a.kpis.active || b.periods - a.periods;
  });

  return { builtAt, today: todayIso, graceDays: GRACE_DAYS, rows: Object.keys(data.rows).length, groups };
}
