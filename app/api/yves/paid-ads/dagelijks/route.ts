import { NextRequest, NextResponse } from "next/server";

import { getAccess } from "@/lib/access-store";
import { verifySession } from "@/lib/auth";
import { todayInAmsterdam } from "@/lib/ringside/seat-state";
import { AUTOMATISCH, maakAnalyse } from "@/lib/yves/analyse-maken";
import { alVanVandaag } from "@/lib/yves/dagelijks";
import { leesLaatsteAnalyse } from "@/lib/yves/opslag";

/**
 * De analyse van elke ochtend voor `/yves/paid-ads` (cron in `vercel.json`).
 * Zo staat de werklijst klaar als het paid-team begint. Staat er vandaag al
 * een analyse van het hele account (bijvoorbeeld met de knop), dan slaat hij
 * over, zodat de besluiten daarop blijven staan.
 *
 * Alleen met `CRON_SECRET`, of als ingelogde admin (om hem met de hand te
 * starten). Een melding in Teams gaat via de bron `paid-ads` in
 * `lib/notify/sources/paid-ads.ts`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function magDraaien(req: NextRequest): Promise<boolean> {
  const geheim = process.env.CRON_SECRET;
  if (geheim) {
    if (req.headers.get("authorization") === `Bearer ${geheim}`) return true;
    if (req.headers.get("x-cron-secret") === geheim) return true;
  }
  const cookie = req.cookies.get("psv_session")?.value;
  const sessie = cookie ? verifySession(cookie) : null;
  return Boolean(sessie && (await getAccess(sessie.email)).isAdmin);
}

export async function GET(req: NextRequest) {
  if (!(await magDraaien(req))) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });

  const vorige = await leesLaatsteAnalyse().catch(() => null);
  if (alVanVandaag(vorige, todayInAmsterdam())) {
    return NextResponse.json({ overgeslagen: true, reden: "Er is vandaag al een analyse van het hele account." });
  }

  try {
    const analyse = await maakAnalyse({ focus: "", door: AUTOMATISCH, signal: req.signal });
    return NextResponse.json({
      id: analyse.id,
      aanbevelingen: analyse.aanbevelingen.length,
      adviezen: analyse.adviezen.length,
    });
  } catch (err) {
    console.error("[yves/paid-ads/dagelijks]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: err instanceof Error ? err.message.slice(0, 300) : "De analyse is niet gelukt." }, { status: 500 });
  }
}
