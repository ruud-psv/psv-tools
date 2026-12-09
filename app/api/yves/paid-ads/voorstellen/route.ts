import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { leesVoorstellen } from "@/lib/yves/opslag";

/** De laatste voorstellen uit de chat, nieuwste eerst; voor de werklijst op het tabblad Vandaag. */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json({ voorstellen: await leesVoorstellen() });
  } catch (err) {
    console.error("[yves/paid-ads/voorstellen]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De voorstellen konden niet worden gelezen." }, { status: 500 });
  }
}
