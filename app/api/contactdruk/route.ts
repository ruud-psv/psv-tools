import { NextRequest, NextResponse } from "next/server";

import { requireEmail } from "@/lib/api-session";
import { isDag } from "@/lib/asana/kalender";
import { asanaFoutAntwoord, takenVanWeek } from "@/lib/contactdruk/week";

/**
 * De e-mails uit het Asana-productiebord voor de pagina Contactdruk
 * (`/dashboard/contactdruk`), voor één week: `?week=JJJJ-MM-DD` (een dag in
 * die week). Alleen ingelogd en voor wie de pagina mag zien (`API_PAGES` in
 * `lib/access.ts`). Leest alleen; er gaat niets naar Asana.
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const week = req.nextUrl.searchParams.get("week") ?? "";
  if (!isDag(week)) return NextResponse.json({ error: "Kies een week (JJJJ-MM-DD)." }, { status: 400, headers });

  try {
    const { maandag, zondag, taken } = await takenVanWeek(week);
    return NextResponse.json({ maandag, zondag, taken, opgehaaldOm: new Date().toISOString() }, { headers });
  } catch (err) {
    return asanaFoutAntwoord(err, "contactdruk", headers);
  }
}
