import {
  fetchMetaAangepasteConversies,
  fetchMetaAdSetInstellingen,
  fetchMetaAdSetTotaal,
  fetchMetaKern,
  isMetaConfigured,
  metaAccountPath,
  type ResultaatVoor,
} from "@/lib/paid-ads/connectors/meta";
import { leesDoelen } from "@/lib/paid-ads/doelen-store";
import { LEERFASE_DAGEN } from "@/lib/paid-ads/methode";
import { todayInAmsterdam } from "@/lib/ringside/seat-state";

import { inFocus, selecteer, vensters, type Selectie, type Vensters } from "./advertentiesets";
import { AD_ACCOUNT_ID } from "./meta-mcp";
import { RESULTAAT_DEFINITIES, actieTypes, definitieVoor, zoekConversie } from "./resultaten";

/**
 * Haalt de cijfers voor de analyse op met de koppeling van het Paid
 * Ads-dashboard (`META_ADS_ACCESS_TOKEN`), en de CPA-doelen die collega's in
 * het dashboard instellen. Waar een eigen resultaat is afgesproken
 * (`./resultaten.ts`), telt dat als resultaat, met zijn eigen CPA-doel.
 * Alleen lezen.
 */

export class AnalyseDataFout extends Error {}

export async function haalAdvertentiesetsOp(focus: string, signal?: AbortSignal): Promise<{ selectie: Selectie; vensters: Vensters }> {
  if (!isMetaConfigured()) {
    throw new AnalyseDataFout("Paid Ads is niet gekoppeld aan Meta (META_ADS_ACCESS_TOKEN en META_ADS_ACCOUNT_ID).");
  }
  // Doorvoeren gebeurt met het token van de assistent, in dit ene account.
  if (metaAccountPath() !== AD_ACCOUNT_ID) {
    throw new AnalyseDataFout(`Paid Ads leest account ${metaAccountPath()}, maar de assistent werkt met ${AD_ACCOUNT_ID}.`);
  }

  // De aangepaste conversies, voor de eigen resultaten. Lukt het niet, dan
  // telt de gebeurtenis zelf (breder); de tabel zegt dat.
  const conversies = await fetchMetaAangepasteConversies().catch((err) => {
    console.warn("[yves/paid-ads] aangepaste conversies niet opgehaald:", err instanceof Error ? err.message : err);
    return [];
  });
  const acties = new Map<string, string[]>();
  const gevonden = new Map<string, boolean>();
  for (const d of RESULTAAT_DEFINITIES) {
    const { acties: types, precies } = actieTypes(d, zoekConversie(conversies, d.naam)?.id ?? null);
    acties.set(d.naam, types);
    gevonden.set(d.naam, precies);
  }
  const resultaatVoor: ResultaatVoor = (ctx) => {
    const d = definitieVoor(ctx.businessUnit, ctx.phase);
    return d ? (acties.get(d.naam) ?? null) : null;
  };

  const v = vensters(todayInAmsterdam(), LEERFASE_DAGEN);
  const [nu, vorige, doelen] = await Promise.all([
    fetchMetaKern(v.nu, { ads: true, signal, resultaatVoor }),
    fetchMetaKern(v.vorige, { signal, resultaatVoor }),
    leesDoelen(),
  ]);

  const adSets = nu.adSets.filter((s) => inFocus(nu.context.get(s.campaignId)?.name ?? "", focus));
  const ids = adSets.map((s) => s.id);
  const [instellingen, totaal] = await Promise.all([
    fetchMetaAdSetInstellingen(ids, signal),
    fetchMetaAdSetTotaal(ids, signal),
  ]);

  const selectie = selecteer({
    context: nu.context,
    adSets,
    ads: nu.ads,
    vorige: vorige.adSets,
    instellingen,
    totaal,
    doelen: doelen.cpa,
    nu: new Date(),
    minDagen: LEERFASE_DAGEN,
    definities: RESULTAAT_DEFINITIES,
    gevonden,
  });
  return { selectie, vensters: v };
}
