import { NextRequest, NextResponse } from "next/server";

import {
  fetchMetaAdSetInstellingen,
  fetchMetaAdSetPlanning,
  isMetaConfigured,
  metaAccountPath,
} from "@/lib/paid-ads/connectors/meta";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { invoerTekst } from "@/lib/yves/logboek";
import { AD_ACCOUNT_ID } from "@/lib/yves/meta-mcp";
import { DOORVOER_TOOL, MetaMcpConfigFout, doorvoerSchema, voerDoor } from "@/lib/yves/meta-mcp-lijst";
import { nieuwId, schrijfLogboek } from "@/lib/yves/opslag";
import {
  amsterdamTijdstip,
  controleerEinde,
  eindArgumenten,
  planningRegels,
  wijzigingTekst,
} from "@/lib/yves/planning";

/**
 * De planning van `/yves/paid-ads`.
 * - GET: de advertentiesets die aan staan, met hun einddatum (gelezen met de
 *   koppeling van het Paid Ads-dashboard).
 * - POST `{ id, datum, tijd }`: één advertentieset krijgt die einddatum, in
 *   Nederlandse tijd. PSV Tools roept zelf `ads_update_entity` aan, zonder
 *   model ertussen, en schrijft het in het logboek. De pagina stuurt bij een
 *   selectie één aanvraag per advertentieset.
 * Nooit iets aanzetten: een advertentieset die al is afgelopen, krijgt geen
 * nieuwe einddatum (`controleerEinde`).
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^\d{5,30}$/;

function fout(error: string, status: number) {
  return NextResponse.json({ error }, { status });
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
    const nu = new Date();
    return NextResponse.json({ regels: planningRegels(await fetchMetaAdSetPlanning(), nu), opgehaald: nu.toISOString() });
  } catch (err) {
    console.error("[yves/paid-ads/planning]", err instanceof Error ? err.message : err);
    return fout("De advertentiesets konden niet bij Meta worden opgehaald. Probeer het opnieuw.", 502);
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const niet = accountFout();
  if (niet) return fout(niet, 503);

  const body = (await req.json().catch(() => ({}))) as { id?: unknown; datum?: unknown; tijd?: unknown };
  if (typeof body.id !== "string" || !ID.test(body.id)) return fout("Ongeldige advertentieset.", 400);
  const eind = typeof body.datum === "string" && typeof body.tijd === "string" ? amsterdamTijdstip(body.datum, body.tijd) : null;
  if (!eind) return fout("Kies een bestaande datum en tijd.", 400);

  // Hoe de advertentieset er nu bij staat, bij Meta zelf; niet wat de pagina denkt.
  const inst = (await fetchMetaAdSetInstellingen([body.id]).catch(() => new Map())).get(body.id);
  if (!inst) return fout("Deze advertentieset is niet gevonden in het account.", 404);
  const nu = new Date();
  const reden = controleerEinde(eind, inst, nu);
  if (reden) return fout(reden, 409);

  const schema = await doorvoerSchema().catch(() => null);
  const args = eindArgumenten(body.id, eind, schema);
  if (!args.ok) return fout(`Dit mag niet: ${args.reden}.`, 409);

  let uitkomst: { gelukt: boolean; melding: string };
  try {
    uitkomst = await voerDoor(args.argumenten);
  } catch (err) {
    if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/planning]", err instanceof Error ? err.message : err);
    uitkomst = {
      gelukt: false,
      melding: err instanceof MetaMcpConfigFout ? err.message : "Meta was niet bereikbaar. Probeer het opnieuw.",
    };
  }

  const wijziging = wijzigingTekst(inst.end_time ?? null, eind);
  const invoer = invoerTekst(args.argumenten);
  console.info("[yves/paid-ads/planning]", sessie.email, DOORVOER_TOOL, uitkomst.gelukt ? "gelukt" : "mislukt", invoer);
  await schrijfLogboek([
    {
      id: nieuwId(),
      tijd: nu.toISOString(),
      door: sessie.email,
      bron: "planning",
      tool: DOORVOER_TOOL,
      wat: `${wijziging} (${inst.name ?? body.id})`.slice(0, 400),
      invoer,
      gelukt: uitkomst.gelukt,
      melding: uitkomst.melding,
    },
  ]).catch((err) => console.error("[yves/paid-ads/planning] logboek schrijven mislukt:", err instanceof Error ? err.message : err));

  return NextResponse.json({ gelukt: uitkomst.gelukt, melding: uitkomst.melding, eind });
}
