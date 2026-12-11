import { NextRequest, NextResponse } from "next/server";

import { readJsonBody, requireAdmin } from "@/lib/api-admin";
import { leesInstellingen, schrijfInstellingen } from "@/lib/gebruik/instellingen";
import { leesRapport } from "@/lib/gebruik/lezen";
import { PERIODES, type Periode } from "@/lib/gebruik/rapport";
import { blobGebruikStore, gebruikMap } from "@/lib/gebruik/store";

/**
 * Beheer > Gebruik. Alleen voor admins.
 *
 * - GET `?periode=7|30|90`: de instellingen, wanneer de cijfers zijn
 *   bijgewerkt, en het rapport (alleen totalen, nooit per persoon).
 * - POST `{ aan?, adminsMeetellen? }`: meten aan- of uitzetten.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;

  const gevraagd = Number(req.nextUrl.searchParams.get("periode"));
  const periode: Periode = (PERIODES as readonly number[]).includes(gevraagd) ? (gevraagd as Periode) : 30;
  const store = blobGebruikStore();
  try {
    const [instellingen, { rapport, status }] = await Promise.all([leesInstellingen(store, { vers: true }), leesRapport(store, periode)]);
    return NextResponse.json(
      { instellingen, status, rapport, omgeving: gebruikMap() === "gebruik/" ? "productie" : "test" },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("[beheer/gebruik] lezen mislukt:", err);
    return NextResponse.json({ error: "De cijfers konden niet worden gelezen. Probeer het opnieuw." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;

  const body = await readJsonBody(req);
  if (!body) return NextResponse.json({ error: "Ongeldig verzoek." }, { status: 400 });

  const store = blobGebruikStore();
  const huidig = await leesInstellingen(store, { vers: true });
  const nieuw = {
    aan: typeof body.aan === "boolean" ? body.aan : huidig.aan,
    adminsMeetellen: typeof body.adminsMeetellen === "boolean" ? body.adminsMeetellen : huidig.adminsMeetellen,
    gewijzigdOp: new Date().toISOString(),
    gewijzigdDoor: admin.email,
  };
  await schrijfInstellingen(store, nieuw);
  console.info(`[beheer/gebruik] ${admin.email} zette meten ${nieuw.aan ? "aan" : "uit"} (admins meetellen: ${nieuw.adminsMeetellen ? "ja" : "nee"})`);
  return NextResponse.json({ instellingen: nieuw }, { headers: NO_STORE });
}
