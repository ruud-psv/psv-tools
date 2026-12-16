import { NextRequest, NextResponse } from "next/server";

import { fetchMetaAdsOpId, type MetaAdPlanning } from "@/lib/paid-ads/connectors/meta";
import { magCronDraaien } from "@/lib/yves/cron-toegang";
import { invoerTekst } from "@/lib/yves/logboek";
import { DOORVOER_TOOL, MetaMcpConfigFout, doorvoerSchema, voerDoor } from "@/lib/yves/meta-mcp-lijst";
import { leesPlanning, nieuwId, schrijfLogboek, wijzigPlanning } from "@/lib/yves/opslag";
import { afgehandeld, pauzeArgumenten, teDoen, tijdKort, tijdstip, type GeplandeUitzet } from "@/lib/yves/planning";

/**
 * Voert de planning van `/yves/paid-ads` uit (cron in `vercel.json`, elke vijf
 * minuten): elke advertentie waarvan het moment voorbij is, gaat met
 * `ads_update_entity` op pauze. Alleen pauzeren; nooit iets aanzetten. Elke
 * uitvoering komt in het logboek, op naam van wie hem inplande.
 *
 * Alleen met `CRON_SECRET`, of als ingelogde admin (om hem met de hand te
 * starten). Is er niets te doen, dan leest hij alleen het planningsbestand.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Zoveel advertenties per keer; de rest volgt over vijf minuten. */
const MAX_PER_RONDE = 25;

async function voerUit(
  g: GeplandeUitzet,
  stand: Map<string, MetaAdPlanning> | null,
  schema: Record<string, unknown> | null
): Promise<{ status: "uitgezet" | "mislukt"; melding: string; naarMeta?: Record<string, unknown> }> {
  const ad = stand?.get(g.advertentieId);
  if (stand && !ad) return { status: "mislukt", melding: "De advertentie staat niet (meer) in het account." };
  // Zelf al uit (of gearchiveerd): niets te doen. Staat alleen de set of
  // campagne uit, dan toch pauzeren, zodat hij uit blijft als die weer aangaat.
  if (ad && ad.status && ad.status !== "ACTIVE") return { status: "uitgezet", melding: "Stond al uit." };

  const args = pauzeArgumenten(g.advertentieId, schema);
  if (!args.ok) return { status: "mislukt", melding: `Dit mag niet: ${args.reden}.` };
  try {
    const uitkomst = await voerDoor(args.argumenten);
    return { status: uitkomst.gelukt ? "uitgezet" : "mislukt", melding: uitkomst.melding, naarMeta: args.argumenten };
  } catch (err) {
    if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/planning/uitvoeren]", err instanceof Error ? err.message : err);
    return {
      status: "mislukt",
      melding: err instanceof MetaMcpConfigFout ? err.message : "Meta was niet bereikbaar.",
      naarMeta: args.argumenten,
    };
  }
}

export async function GET(req: NextRequest) {
  if (!(await magCronDraaien(req))) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });

  const nu = new Date();
  let beurt: GeplandeUitzet[];
  try {
    beurt = teDoen(await leesPlanning(), nu).slice(0, MAX_PER_RONDE);
  } catch (err) {
    console.error("[yves/paid-ads/planning/uitvoeren] planning lezen mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De planning kon niet worden gelezen." }, { status: 500 });
  }
  if (!beurt.length) return NextResponse.json({ uitgevoerd: 0 });

  // Hoe de advertenties er nu bij staan. Lukt dat niet, dan toch pauzeren.
  const stand = await fetchMetaAdsOpId(beurt.map((g) => g.advertentieId)).catch((err) => {
    console.warn("[yves/paid-ads/planning/uitvoeren] stand niet opgehaald:", err instanceof Error ? err.message : err);
    return null;
  });
  const schema = await doorvoerSchema().catch(() => null);

  const uitkomsten: { id: string; status: string }[] = [];
  for (const g of beurt) {
    // Intussen geannuleerd of al door een andere ronde gedaan? Dan niet.
    const nogGepland = (await leesPlanning().catch(() => [] as GeplandeUitzet[])).some(
      (x) => x.id === g.id && x.status === "gepland"
    );
    if (!nogGepland) continue;

    const uitkomst = await voerUit(g, stand, schema);
    const klaar = new Date();
    await wijzigPlanning((items) => afgehandeld(items, g.id, { status: uitkomst.status, melding: uitkomst.melding }, klaar)).catch(
      (err) => console.error("[yves/paid-ads/planning/uitvoeren] bewaren mislukt:", err instanceof Error ? err.message : err)
    );
    if (uitkomst.naarMeta) {
      const t = tijdstip(g.op);
      await schrijfLogboek([
        {
          id: nieuwId(),
          tijd: klaar.toISOString(),
          door: g.door,
          bron: "planning",
          tool: DOORVOER_TOOL,
          wat: `Uitzetten, gepland op ${t === null ? g.op : tijdKort(t)}: ${g.advertentie} (${g.advertentieset})`.slice(0, 400),
          invoer: invoerTekst(uitkomst.naarMeta),
          gelukt: uitkomst.status === "uitgezet",
          melding: uitkomst.melding,
        },
      ]).catch((err) =>
        console.error("[yves/paid-ads/planning/uitvoeren] logboek schrijven mislukt:", err instanceof Error ? err.message : err)
      );
    }
    console.info("[yves/paid-ads/planning/uitvoeren]", g.advertentieId, uitkomst.status);
    uitkomsten.push({ id: g.id, status: uitkomst.status });
  }
  return NextResponse.json({ uitgevoerd: uitkomsten.length, uitkomsten });
}
