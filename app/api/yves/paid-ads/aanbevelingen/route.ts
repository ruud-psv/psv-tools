import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { nieuweStatus, type Besluit } from "@/lib/yves/analyse";
import { invoerTekst, type LogRegel } from "@/lib/yves/logboek";
import { DOORVOER_TOOL, MetaMcpConfigFout, voerDoor } from "@/lib/yves/meta-mcp-lijst";
import { bewaarAnalyse, leesLaatsteAnalyse, nieuwId, schrijfLogboek } from "@/lib/yves/opslag";

/**
 * Een besluit over een aanbeveling uit de laatste analyse:
 * - `doorvoeren`: PSV Tools roept zelf `ads_update_entity` aan met precies de
 *   argumenten die op de pagina stonden. Geen model ertussen. Meta houdt zijn
 *   eigen blokkades aan; een weigering wordt "mislukt", met de melding.
 * - `gedaan`: het paid-team deed het zelf in Ads Manager.
 * - `afwijzen`: niet doen.
 * Doorvoeren komt altijd in het logboek, ook als het mislukt.
 *
 * Body: `{ analyseId, id, besluit }`. Antwoord: `{ aanbeveling }`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BESLUITEN: Besluit[] = ["doorvoeren", "gedaan", "afwijzen"];

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = (await req.json().catch(() => ({}))) as { analyseId?: unknown; id?: unknown; besluit?: unknown };
  if (typeof body.id !== "string" || !BESLUITEN.includes(body.besluit as Besluit)) {
    return NextResponse.json({ error: "Ongeldige aanvraag." }, { status: 400 });
  }
  const besluit = body.besluit as Besluit;

  const analyse = await leesLaatsteAnalyse().catch((err) => {
    console.error("[yves/paid-ads/aanbevelingen] analyse lezen mislukt:", err instanceof Error ? err.message : err);
    return undefined;
  });
  if (analyse === undefined) return NextResponse.json({ error: "De analyse kon niet worden gelezen." }, { status: 500 });
  if (!analyse || analyse.id !== body.analyseId) {
    return NextResponse.json({ error: "Er is intussen een nieuwe analyse. Ververs de pagina." }, { status: 409 });
  }
  const aanbeveling = analyse.aanbevelingen.find((a) => a.id === body.id);
  if (!aanbeveling) return NextResponse.json({ error: "Deze aanbeveling bestaat niet (meer)." }, { status: 404 });

  const doel = nieuweStatus(aanbeveling, besluit);
  if (!doel) {
    return NextResponse.json({ error: "Dit kan niet meer met deze aanbeveling." }, { status: 409 });
  }

  const nu = new Date().toISOString();
  if (besluit === "doorvoeren" && aanbeveling.argumenten) {
    let uitkomst: { gelukt: boolean; melding: string };
    try {
      uitkomst = await voerDoor(aanbeveling.argumenten);
    } catch (err) {
      if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/aanbevelingen]", err instanceof Error ? err.message : err);
      uitkomst = {
        gelukt: false,
        melding: err instanceof MetaMcpConfigFout ? err.message : "Meta was niet bereikbaar. Probeer het opnieuw.",
      };
    }
    aanbeveling.status = uitkomst.gelukt ? "doorgevoerd" : "mislukt";
    aanbeveling.melding = uitkomst.melding;
    const regel: LogRegel = {
      id: nieuwId(),
      tijd: nu,
      door: sessie.email,
      bron: "aanbeveling",
      tool: DOORVOER_TOOL,
      wat: `${aanbeveling.titel} (${aanbeveling.advertentieset || aanbeveling.campagne})`.slice(0, 400),
      invoer: invoerTekst(aanbeveling.argumenten),
      gelukt: uitkomst.gelukt,
      melding: uitkomst.melding,
    };
    console.info("[yves/paid-ads/aanbevelingen]", sessie.email, DOORVOER_TOOL, uitkomst.gelukt ? "gelukt" : "mislukt", regel.invoer);
    await schrijfLogboek([regel]).catch((err) =>
      console.error("[yves/paid-ads/aanbevelingen] logboek schrijven mislukt:", err instanceof Error ? err.message : err)
    );
  } else {
    aanbeveling.status = doel;
  }
  aanbeveling.besluitDoor = sessie.email;
  aanbeveling.besluitOp = nu;
  try {
    await bewaarAnalyse(analyse);
  } catch (err) {
    console.error("[yves/paid-ads/aanbevelingen] analyse bewaren mislukt:", err instanceof Error ? err.message : err);
    // Een doorgevoerde wijziging staat al in het logboek; alleen de status op de pagina ontbreekt.
    return NextResponse.json({ error: "Het besluit kon niet worden opgeslagen. Kijk in het logboek wat er is gebeurd." }, { status: 500 });
  }
  return NextResponse.json({ aanbeveling });
}
