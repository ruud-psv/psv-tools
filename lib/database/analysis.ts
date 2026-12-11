/**
 * De rekenkern van de Database-tool: een campagne-export naast de SSO-bron
 * leggen, en campagnes onderling vergelijken.
 *
 * De afgesproken definities:
 *
 *   nieuw     ID staat in de bron met aanmaakdatum ≥ startdatum campagne
 *   bestaand  ID staat in de bron met aanmaakdatum < startdatum campagne
 *   onbekend  ID staat niet in de bron
 *
 * "Onbekend" is geen restcategorie maar een signaal: meestal betekent het dat
 * de bronexport ouder is dan de campagne, en dan zijn de andere twee getallen
 * ook niet af. Vandaar `sourceEndsBeforeCampaign` in de uitkomst.
 *
 * Alles draait op gesorteerde indexen uit `index-format`, dus elke telling is
 * één merge-join: geen hashmap met een miljoen sleutels in het geheugen van een
 * serverless function.
 */

import {
  dayAt,
  dayToIso,
  intersectionSize,
  isoToDay,
  mergeJoin,
  participationCounts,
  pick,
  type PackedIndex,
} from "@/lib/database/index-format";
import type {
  Campaign,
  CampaignAnalysis,
  DailyPoint,
  OverlapResult,
  SourceVersion,
} from "@/lib/database/types";

/**
 * De afspraak voor "nieuw", op één plek: het account is aangemaakt op of na de
 * startdatum van de campagne. Ook een account van na de einddatum telt, en er
 * wordt niet gekeken of het via déze campagne binnenkwam. Daardoor kan één
 * persoon bij meerdere campagnes als nieuw tellen (zie `newAcrossCampaigns`).
 */
export function isNewRecord(creationDay: number, campaignStartDay: number): boolean {
  return creationDay >= campaignStartDay;
}

/**
 * Telt een campagne uit tegen de bron.
 *
 * `campaign` en `source` moeten allebei ontdubbeld zijn — `dedupe()` doet dat
 * en houdt per ID de vroegste datum aan, dus een deelnemer telt hier één keer
 * mee, ook als die drie keer heeft meegedaan.
 */
export function analyzeCampaign(
  campaign: PackedIndex,
  source: PackedIndex,
  campaignMeta: Pick<Campaign, "startDate" | "endDate">,
  sourceVersion: SourceVersion
): CampaignAnalysis {
  const startDay = isoToDay(campaignMeta.startDate);
  if (startDay < 0) {
    throw new Error(`Ongeldige startdatum: ${campaignMeta.startDate}`);
  }

  let isNew = 0;
  let existing = 0;
  let unknown = 0;

  // Per deelnamedag de drie uitkomsten. De deelnamedatum komt uit de
  // campagne-export; de aanmaakdatum uit de bron bepaalt alleen het hokje.
  const byDay = new Map<number, DailyPoint>();
  const bucket = (day: number): DailyPoint => {
    let point = byDay.get(day);
    if (!point) {
      point = { date: dayToIso(day), isNew: 0, existing: 0, unknown: 0 };
      byDay.set(day, point);
    }
    return point;
  };

  mergeJoin(
    campaign,
    source,
    (ci, si) => {
      const point = bucket(dayAt(campaign, ci));
      if (isNewRecord(dayAt(source, si), startDay)) {
        isNew++;
        point.isNew++;
      } else {
        existing++;
        point.existing++;
      }
    },
    (ci) => {
      unknown++;
      bucket(dayAt(campaign, ci)).unknown++;
    }
  );

  const daily = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    sourceVersionId: sourceVersion.id,
    analyzedAt: new Date().toISOString(),
    isNew,
    existing,
    unknown,
    daily,
    sourceEndsBeforeCampaign:
      !!sourceVersion.lastRecordDate &&
      !!campaignMeta.endDate &&
      sourceVersion.lastRecordDate < campaignMeta.endDate,
    sourceLastRecordDate: sourceVersion.lastRecordDate,
  };
}

/** Of een uitkomst nog tegen de huidige bron is geteld. */
export function isStale(
  campaign: Campaign,
  activeVersionId: string | null
): boolean {
  return (
    !campaign.analysis ||
    !activeVersionId ||
    campaign.analysis.sourceVersionId !== activeVersionId
  );
}

/**
 * De overlapmatrix en de verdeling "meegedaan aan 1 / 2 / 3+ campagnes".
 *
 * De matrix is symmetrisch en de diagonaal is het eigen aantal unieke
 * deelnemers; dat scheelt de helft van de merge-joins en leest in de UI als een
 * totaal per rij.
 */
export function buildOverlap(
  entries: { campaign: Campaign; index: PackedIndex }[]
): OverlapResult {
  const n = entries.length;
  const matrix: number[][] = Array.from({ length: n }, () =>
    new Array<number>(n).fill(0)
  );

  for (let i = 0; i < n; i++) {
    matrix[i][i] = entries[i].index.count;
    for (let j = i + 1; j < n; j++) {
      const shared = intersectionSize(entries[i].index, entries[j].index);
      matrix[i][j] = shared;
      matrix[j][i] = shared;
    }
  }

  return {
    campaigns: entries.map((e) => ({
      id: e.campaign.id,
      title: e.campaign.title,
      uniqueParticipants: e.index.count,
    })),
    matrix,
    participation: participationCounts(entries.map((e) => e.index)),
  };
}

/* ---------- Over campagnes heen ---------- */

/** Deelnamedagen `YYYY-MM-DD`, beide grenzen inclusief; zonder grens: alles. */
export interface DayRange {
  from?: string;
  to?: string;
}

/** Hoeveel personen ergens in meededen, en hoeveel daarvan in meer dan één. */
export interface AcrossCount {
  unique: number;
  inMultiple: number;
}

function dayBounds(range: DayRange | undefined): { from: number; to: number } {
  const from = range?.from ? isoToDay(range.from) : 0;
  const to = range?.to ? isoToDay(range.to) : Number.MAX_SAFE_INTEGER;
  if (from < 0 || to < 0) {
    throw new Error(`Ongeldige periode: ${range?.from ?? ""} tot ${range?.to ?? ""}`);
  }
  return { from, to };
}

function across(counts: number[]): AcrossCount {
  const sum = (list: number[]) => list.reduce((total, n) => total + (n ?? 0), 0);
  return { unique: sum(counts), inMultiple: sum(counts.slice(1)) };
}

/**
 * Unieke deelnemers over meerdere campagnes samen, met alleen de deelnames
 * binnen `range` (de dag van de eerste deelname, net als bij `daily`). De
 * unieke deelnemers per campagne optellen telt wie aan twee campagnes meedeed
 * twee keer.
 */
export function participantsAcross(indexes: PackedIndex[], range?: DayRange): AcrossCount {
  const { from, to } = dayBounds(range);
  return across(
    participationCounts(
      indexes.map((index) =>
        pick(index, (i) => {
          const day = dayAt(index, i);
          return day >= from && day <= to;
        })
      )
    )
  );
}

/**
 * Hoeveel unieke personen bij minstens één van de campagnes als nieuw tellen,
 * met dezelfde regel als `analyzeCampaign` en alleen deelnames binnen `range`.
 * Optellen per campagne klopt niet: een account van 10 augustus is nieuw bij
 * elke campagne die daarvoor begon. `perCampaign` is het aantal nieuw per
 * campagne tegen deze bron, in de volgorde van `entries`.
 */
export function newAcrossCampaigns(
  entries: { startDate: string; index: PackedIndex }[],
  source: PackedIndex,
  range?: DayRange
): AcrossCount & { perCampaign: number[] } {
  const { from, to } = dayBounds(range);
  const perCampaign: number[] = [];
  const newOnes = entries.map(({ startDate, index }) => {
    const startDay = isoToDay(startDate);
    if (startDay < 0) throw new Error(`Ongeldige startdatum: ${startDate}`);
    const isNew = new Uint8Array(index.count);
    mergeJoin(index, source, (ci, si) => {
      const day = dayAt(index, ci);
      if (day >= from && day <= to && isNewRecord(dayAt(source, si), startDay)) isNew[ci] = 1;
    });
    const picked = pick(index, (i) => isNew[i] === 1);
    perCampaign.push(picked.count);
    return picked;
  });
  return { ...across(participationCounts(newOnes)), perCampaign };
}
