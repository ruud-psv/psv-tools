/**
 * De handelingen die opslag en rekenkern combineren, zodat de route handlers
 * dun blijven en het hertellen na een nieuwe bron-upload maar op één plek staat.
 */

import {
  analyzeCampaign,
  isStale,
  newAcrossCampaigns,
  participantsAcross,
  type AcrossCount,
  type DayRange,
} from "@/lib/database/analysis";
import {
  getCampaign,
  listCampaigns,
  readCampaignIndex,
  saveCampaign,
} from "@/lib/database/campaign-store";
import {
  getActiveVersion,
  getSourceState,
  readSourceIndex,
} from "@/lib/database/source-store";
import { HASH_VERSION, type PackedIndex } from "@/lib/database/index-format";
import type { Campaign, SourceVersion } from "@/lib/database/types";

export class DatabaseError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Wat de pagina bij het laden ophaalt (`GET /api/database/campaigns`), en wat
 * de assistent leest (`database_campagnes`): alle campagnes met hun opgeslagen
 * uitkomst, nieuwste eerst, en welke uitkomsten tegen een oudere bron zijn
 * geteld.
 */
export async function loadCampaignOverview(): Promise<{
  campaigns: Campaign[];
  activeVersionId: string | null;
  activeVersion: SourceVersion | null;
  staleCount: number;
}> {
  const [campaigns, state] = await Promise.all([listCampaigns(), getSourceState()]);
  return {
    campaigns,
    activeVersionId: state.activeVersionId,
    activeVersion: state.versions.find((v) => v.id === state.activeVersionId) ?? null,
    staleCount: campaigns.filter((c) => isStale(c, state.activeVersionId)).length,
  };
}

/**
 * Telt een rij campagnes samen, zonder iemand dubbel te tellen: unieke
 * deelnemers, en unieke personen die bij minstens één campagne als nieuw
 * tellen (tegen de actieve bron). Alleen deelnames binnen `range`.
 *
 * Leest de deelnemerslijsten en, voor "nieuw", de bronindex; dat is zwaarder
 * dan de opgeslagen uitkomsten, dus alleen aanroepen voor twee of meer
 * campagnes.
 */
export async function countAcrossCampaigns(
  campaigns: Campaign[],
  range?: DayRange
): Promise<{
  participants: AcrossCount;
  /** Null zonder actieve bron. */
  isNew: (AcrossCount & { perCampaign: Record<string, number> }) | null;
  /** Campagnes die niet mee konden: lijst ontbreekt of oudere versie van de tool. */
  skipped: string[];
}> {
  // In groepjes: een zoekterm kan tientallen campagnes opleveren.
  const indexes: (PackedIndex | null)[] = [];
  for (let start = 0; start < campaigns.length; start += 8) {
    indexes.push(
      ...(await Promise.all(
        campaigns
          .slice(start, start + 8)
          .map((c) => (c.hashVersion === HASH_VERSION ? readCampaignIndex(c.id) : null))
      ))
    );
  }
  const entries: { campaign: Campaign; index: PackedIndex }[] = [];
  const skipped: string[] = [];
  campaigns.forEach((campaign, i) => {
    const index = indexes[i];
    if (index) entries.push({ campaign, index });
    else skipped.push(campaign.id);
  });

  const participants = participantsAcross(
    entries.map((e) => e.index),
    range
  );

  const version = await getActiveVersion();
  if (!version || version.hashVersion !== HASH_VERSION) {
    return { participants, isNew: null, skipped };
  }
  const source = await readSourceIndex(version.id);
  if (!source) throw new DatabaseError("Het bronbestand kon niet worden gelezen.", 500);

  const counted = newAcrossCampaigns(
    entries.map((e) => ({ startDate: e.campaign.startDate, index: e.index })),
    source,
    range
  );
  return {
    participants,
    isNew: {
      unique: counted.unique,
      inMultiple: counted.inMultiple,
      perCampaign: Object.fromEntries(
        entries.map((e, i) => [e.campaign.id, counted.perCampaign[i]])
      ),
    },
    skipped,
  };
}

/**
 * Telt één campagne opnieuw tegen de actieve bron en slaat het resultaat op.
 * De uitkomst bewaren in plaats van hem bij elke paginaweergave opnieuw
 * berekenen: het overzicht laadt dan zonder de bronindex aan te raken.
 */
export async function analyzeCampaignById(id: string): Promise<Campaign> {
  const campaign = await getCampaign(id);
  if (!campaign) throw new DatabaseError("Campagne niet gevonden.", 404);

  const version = await getActiveVersion();
  if (!version) {
    throw new DatabaseError(
      "Er is nog geen SSO-bronbestand geüpload om tegen te vergelijken."
    );
  }
  if (campaign.hashVersion !== version.hashVersion) {
    throw new DatabaseError(
      "Deze campagne is met een oudere versie van de tool ingelezen en kan niet tegen de huidige bron worden vergeleken. Upload het campagnebestand opnieuw."
    );
  }

  const [campaignIndex, sourceIndex] = await Promise.all([
    readCampaignIndex(id),
    readSourceIndex(version.id),
  ]);
  if (!campaignIndex) {
    throw new DatabaseError("De deelnemerslijst van deze campagne ontbreekt.", 404);
  }
  if (!sourceIndex) {
    throw new DatabaseError("Het bronbestand kon niet worden gelezen.", 500);
  }

  const updated: Campaign = {
    ...campaign,
    analysis: analyzeCampaign(campaignIndex, sourceIndex, campaign, version),
  };
  await saveCampaign(updated);
  return updated;
}

/**
 * Telt alle campagnes opnieuw. Bewust serieel: elke analyse leest dezelfde
 * bronindex, en die staat na de eerste in het geheugen van de function —
 * parallel starten zou hem meermaals tegelijk ophalen.
 */
export async function analyzeAllCampaigns(
  onlyStale = false
): Promise<{ updated: number; failed: { id: string; title: string; error: string }[] }> {
  const version = await getActiveVersion();
  if (!version) {
    throw new DatabaseError(
      "Er is nog geen SSO-bronbestand geüpload om tegen te vergelijken."
    );
  }

  const campaigns = await listCampaigns();
  const failed: { id: string; title: string; error: string }[] = [];
  let updated = 0;

  for (const campaign of campaigns) {
    if (onlyStale && !isStale(campaign, version.id)) continue;
    try {
      await analyzeCampaignById(campaign.id);
      updated++;
    } catch (err) {
      failed.push({
        id: campaign.id,
        title: campaign.title,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { updated, failed };
}

/** Valideert de velden die een gebruiker van een campagne invult. */
export function parseCampaignFields(input: {
  title?: unknown;
  startDate?: unknown;
  endDate?: unknown;
}): { title: string; startDate: string; endDate: string } {
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 200) : "";
  const startDate = typeof input.startDate === "string" ? input.startDate.trim() : "";
  const endDate = typeof input.endDate === "string" ? input.endDate.trim() : "";

  if (!title) throw new DatabaseError("Geef de campagne een titel.");
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(startDate)) throw new DatabaseError("Ongeldige startdatum.");
  if (!iso.test(endDate)) throw new DatabaseError("Ongeldige einddatum.");
  if (endDate < startDate) {
    throw new DatabaseError("De einddatum ligt vóór de startdatum.");
  }

  return { title, startDate, endDate };
}

export { HASH_VERSION };
