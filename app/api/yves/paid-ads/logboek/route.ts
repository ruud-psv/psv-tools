import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { leesLogboek } from "@/lib/yves/opslag";

/** De wijzigingen die via `/yves/paid-ads` zijn gedaan, nieuwste eerst. */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json({ regels: await leesLogboek() });
  } catch (err) {
    console.error("[yves/paid-ads/logboek]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het logboek kon niet worden gelezen." }, { status: 500 });
  }
}
