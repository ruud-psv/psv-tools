import { NextRequest, NextResponse } from "next/server";

import {
  fetchMetaAdPlanning,
  fetchMetaAdSetPlanning,
  fetchMetaAdsOpId,
  isMetaConfigured,
  metaAccountPath,
} from "@/lib/paid-ads/connectors/meta";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { AD_ACCOUNT_ID } from "@/lib/yves/meta-mcp";
import { leesPlanning, nieuwId, wijzigPlanning, type PlanningBestand } from "@/lib/yves/opslag";
import {
  MAX_PER_KEER,
  amsterdamTijdstip,
  annuleer,
  controleerMoment,
  isAfgelopen,
  magLiveZetten,
  magUitzetten,
  plan,
  planningOverzicht,
  zichtbaar,
  type PlanActie,
  type PlanningAdvertentie,
} from "@/lib/yves/planning";
import { zichtbareBudgetten } from "@/lib/yves/tijdelijk-budget";

/**
 * De planning van `/yves/paid-ads`: advertenties op een vast moment uitzetten.
 * - GET: de advertentiesets met hun advertenties die aan staan (gelezen met de
 *   koppeling van het Paid Ads-dashboard), en wat er is ingepland.
 * - POST `{ advertenties, datum, tijd, actie }`: die advertenties gaan op dat
 *   moment (Nederlandse tijd) uit (`actie: "uit"`, standaard) of live
 *   (`"aan"`). Er verandert nu nog niets bij Meta; de cron
 *   `planning/uitvoeren` voert het op het moment zelf uit. Live zetten kan
 *   alleen voor een advertentie die zelf uit staat in een advertentieset die
 *   aan staat; uitzetten voor een advertentie die aan staat of eerder live gaat.
 * - DELETE `{ id }`: een planning annuleren die nog niet is uitgevoerd.
 * Tijdelijke budgetten per advertentieset: `planning/budget`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^\d{5,30}$/;

function fout(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Wat de pagina van de planning toont: ingeplande advertenties en tijdelijke budgetten. */
function stand(bestand: PlanningBestand, nu: Date) {
  return { ...zichtbaar(bestand.items, nu), budgetten: zichtbareBudgetten(bestand.budgetten, nu) };
}

/** Leest Paid Ads hetzelfde account als waarin de assistent wijzigt? */
function accountFout(): string | null {
  if (!isMetaConfigured()) return "Paid Ads is niet gekoppeld aan Meta (META_ADS_ACCESS_TOKEN en META_ADS_ACCOUNT_ID).";
  if (metaAccountPath() !== AD_ACCOUNT_ID) {
    return `Paid Ads leest account ${metaAccountPath()}, maar de assistent werkt met ${AD_ACCOUNT_ID}.`;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const niet = accountFout();
  if (niet) return fout(niet, 503);
  try {
    const [sets, ads, bestand] = await Promise.all([fetchMetaAdSetPlanning(), fetchMetaAdPlanning(), leesPlanning()]);
    return NextResponse.json({ sets: planningOverzicht(sets, ads, new Date()), ...stand(bestand, new Date()) });
  } catch (err) {
    console.error("[yves/paid-ads/planning]", err instanceof Error ? err.message : err);
    return fout("De advertenties konden niet worden opgehaald. Probeer het opnieuw.", 502);
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const niet = accountFout();
  if (niet) return fout(niet, 503);

  const body = (await req.json().catch(() => ({}))) as { advertenties?: unknown; datum?: unknown; tijd?: unknown; actie?: unknown };
  const actie: PlanActie = body.actie === "aan" ? "aan" : "uit";
  const ids = Array.isArray(body.advertenties) ? [...new Set(body.advertenties)] : [];
  if (!ids.length || ids.length > MAX_PER_KEER || !ids.every((id) => typeof id === "string" && ID.test(id))) {
    return fout(`Kies 1 tot ${MAX_PER_KEER} advertenties.`, 400);
  }
  const op = typeof body.datum === "string" && typeof body.tijd === "string" ? amsterdamTijdstip(body.datum, body.tijd) : null;
  if (!op) return fout("Kies een bestaande datum en tijd.", 400);
  const nu = new Date();
  const reden = controleerMoment(op, nu);
  if (reden) return fout(reden, 409);

  // Hoe de advertenties er nu bij staan, bij Meta zelf; niet wat de pagina denkt.
  let advertenties: Omit<PlanningAdvertentie, "aan">[];
  const overgeslagen: string[] = [];
  try {
    const [adStand, sets, huidig] = await Promise.all([fetchMetaAdsOpId(ids as string[]), fetchMetaAdSetPlanning(), leesPlanning()]);
    // Alleen advertentiesets die aan staan.
    const setNaar = new Map(sets.map((s) => [s.id, s]));
    advertenties = [];
    for (const id of ids as string[]) {
      const ad = adStand.get(id);
      const set = ad?.adset_id ? setNaar.get(ad.adset_id) : undefined;
      const reden =
        actie === "aan"
          ? magLiveZetten(ad, set, nu)
          : !set
            ? "de advertentieset staat uit"
            : isAfgelopen(set, nu)
              ? "de advertentieset is afgelopen"
              : magUitzetten(ad, id, op, huidig.items);
      if (!ad || !set || reden) {
        overgeslagen.push(`${ad?.name ?? id}: ${reden ?? "niet gevonden"}`);
        continue;
      }
      advertenties.push({
        id,
        naam: ad.name ?? id,
        advertentiesetId: set.id,
        advertentieset: set.name ?? set.id,
        campagneId: set.campaign?.id ?? ad.campaign_id ?? "",
        campagne: set.campaign?.name ?? "",
      });
    }
  } catch (err) {
    console.error("[yves/paid-ads/planning]", err instanceof Error ? err.message : err);
    return fout("De advertenties konden niet bij Meta worden gecontroleerd. Probeer het opnieuw.", 502);
  }
  if (!advertenties.length) return fout(`Niets ingepland. ${overgeslagen.join("; ")}.`, 409);

  try {
    const bestand = await wijzigPlanning((b) => ({ ...b, items: plan(b.items, advertenties, op, sessie.email, nu, nieuwId, actie) }));
    console.info("[yves/paid-ads/planning]", sessie.email, "ingepland", actie, advertenties.length, op);
    return NextResponse.json({ ingepland: advertenties.length, overgeslagen, ...stand(bestand ?? { items: [], budgetten: [] }, nu) });
  } catch (err) {
    console.error("[yves/paid-ads/planning] bewaren mislukt:", err instanceof Error ? err.message : err);
    return fout(err instanceof Error && err.message.startsWith("De planning") ? err.message : "De planning kon niet worden bewaard.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof body.id !== "string" || !body.id) return fout("Ongeldige aanvraag.", 400);
  const id = body.id;
  const nu = new Date();
  try {
    const bestand = await wijzigPlanning((b) => {
      const items = annuleer(b.items, id, sessie.email, nu);
      return items ? { ...b, items } : null;
    });
    if (!bestand) return fout("Deze planning is al uitgevoerd of geannuleerd.", 409);
    return NextResponse.json(stand(bestand, nu));
  } catch (err) {
    console.error("[yves/paid-ads/planning] annuleren mislukt:", err instanceof Error ? err.message : err);
    return fout("Annuleren lukte niet. Probeer het opnieuw.", 500);
  }
}
