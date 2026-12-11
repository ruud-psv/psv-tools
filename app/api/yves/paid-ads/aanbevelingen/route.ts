import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { nieuweStatus, type Aanbeveling, type Besluit } from "@/lib/yves/analyse";
import { invoerTekst, type LogBron } from "@/lib/yves/logboek";
import { DOORVOER_TOOL, MetaMcpConfigFout, voerDoor } from "@/lib/yves/meta-mcp-lijst";
import {
  bewaarAnalyse,
  bewaarVoorstel,
  leesLaatsteAnalyse,
  leesVoorstel,
  nieuwId,
  schrijfLogboek,
} from "@/lib/yves/opslag";

/**
 * Een besluit over een aanbeveling uit de laatste analyse, of over een
 * voorstel uit de chat (`bron: "chat"`):
 * - `doorvoeren`: PSV Tools roept zelf `ads_update_entity` aan met precies de
 *   argumenten die op de pagina stonden. Geen model ertussen. Meta houdt zijn
 *   eigen blokkades aan; een weigering wordt "mislukt", met de melding.
 * - `gedaan`: het paid-team deed het zelf in Ads Manager.
 * - `afwijzen`: niet doen.
 * Doorvoeren komt altijd in het logboek, ook als het mislukt.
 *
 * Body: `{ bron?, analyseId?, id, besluit }`. Antwoord: `{ aanbeveling }`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BESLUITEN: Besluit[] = ["doorvoeren", "gedaan", "afwijzen"];

function fout(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Voert het besluit uit op `a` (in place). Bij doorvoeren: Meta aanroepen en het logboek bijwerken. */
async function beslis(a: Aanbeveling, besluit: Besluit, email: string, bron: LogBron): Promise<string | null> {
  const doel = nieuweStatus(a, besluit);
  if (!doel) return "Dit kan niet meer met deze aanbeveling.";
  const nu = new Date().toISOString();
  if (besluit === "doorvoeren" && a.argumenten) {
    let uitkomst: { gelukt: boolean; melding: string };
    try {
      uitkomst = await voerDoor(a.argumenten);
    } catch (err) {
      if (!(err instanceof MetaMcpConfigFout)) console.error("[yves/paid-ads/aanbevelingen]", err instanceof Error ? err.message : err);
      uitkomst = {
        gelukt: false,
        melding: err instanceof MetaMcpConfigFout ? err.message : "Meta was niet bereikbaar. Probeer het opnieuw.",
      };
    }
    a.status = uitkomst.gelukt ? "doorgevoerd" : "mislukt";
    a.melding = uitkomst.melding;
    const invoer = invoerTekst(a.argumenten);
    console.info("[yves/paid-ads/aanbevelingen]", email, bron, DOORVOER_TOOL, uitkomst.gelukt ? "gelukt" : "mislukt", invoer);
    await schrijfLogboek([
      {
        id: nieuwId(),
        tijd: nu,
        door: email,
        bron,
        tool: DOORVOER_TOOL,
        wat: `${a.titel} (${a.advertentieset || a.campagne || a.advertentiesetId})`.slice(0, 400),
        invoer,
        gelukt: uitkomst.gelukt,
        melding: uitkomst.melding,
      },
    ]).catch((err) =>
      console.error("[yves/paid-ads/aanbevelingen] logboek schrijven mislukt:", err instanceof Error ? err.message : err)
    );
  } else {
    a.status = doel;
  }
  a.besluitDoor = email;
  a.besluitOp = nu;
  return null;
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = (await req.json().catch(() => ({}))) as {
    bron?: unknown;
    analyseId?: unknown;
    id?: unknown;
    besluit?: unknown;
  };
  if (typeof body.id !== "string" || !BESLUITEN.includes(body.besluit as Besluit)) {
    return fout("Ongeldige aanvraag.", 400);
  }
  const besluit = body.besluit as Besluit;

  // Een voorstel uit de chat: één bestand per voorstel.
  if (body.bron === "chat") {
    const voorstel = await leesVoorstel(body.id).catch((err) => {
      console.error("[yves/paid-ads/aanbevelingen] voorstel lezen mislukt:", err instanceof Error ? err.message : err);
      return undefined;
    });
    if (voorstel === undefined) return fout("Het voorstel kon niet worden gelezen.", 500);
    if (!voorstel) return fout("Dit voorstel bestaat niet (meer).", 404);
    const niet = await beslis(voorstel, besluit, sessie.email, "voorstel");
    if (niet) return fout(niet, 409);
    try {
      await bewaarVoorstel(voorstel);
    } catch (err) {
      console.error("[yves/paid-ads/aanbevelingen] voorstel bewaren mislukt:", err instanceof Error ? err.message : err);
      return fout("Het besluit kon niet worden opgeslagen. Kijk in het logboek wat er is gebeurd.", 500);
    }
    return NextResponse.json({ aanbeveling: voorstel });
  }

  // Een aanbeveling uit de laatste analyse.
  const analyse = await leesLaatsteAnalyse().catch((err) => {
    console.error("[yves/paid-ads/aanbevelingen] analyse lezen mislukt:", err instanceof Error ? err.message : err);
    return undefined;
  });
  if (analyse === undefined) return fout("De analyse kon niet worden gelezen.", 500);
  if (!analyse || analyse.id !== body.analyseId) return fout("Er is intussen een nieuwe analyse. Ververs de pagina.", 409);
  const aanbeveling = analyse.aanbevelingen.find((a) => a.id === body.id);
  if (!aanbeveling) return fout("Deze aanbeveling bestaat niet (meer).", 404);

  const niet = await beslis(aanbeveling, besluit, sessie.email, "aanbeveling");
  if (niet) return fout(niet, 409);
  try {
    await bewaarAnalyse(analyse);
  } catch (err) {
    console.error("[yves/paid-ads/aanbevelingen] analyse bewaren mislukt:", err instanceof Error ? err.message : err);
    // Een doorgevoerde wijziging staat al in het logboek; alleen de status op de pagina ontbreekt.
    return fout("Het besluit kon niet worden opgeslagen. Kijk in het logboek wat er is gebeurd.", 500);
  }
  return NextResponse.json({ aanbeveling });
}
