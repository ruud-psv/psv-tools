import { NextRequest, NextResponse } from "next/server";

import { requireEmail } from "@/lib/api-session";
import { isDag } from "@/lib/asana/kalender";
import { AdviesFout, vraagAdvies } from "@/lib/contactdruk/advies";
import { asanaFoutAntwoord, takenVanWeek } from "@/lib/contactdruk/week";

/**
 * Advies voor de verdeling van de mails in één week: `POST { week: "JJJJ-MM-DD" }`.
 * Haalt de taken zelf opnieuw op uit Asana (de pagina stuurt alleen de week)
 * en laat Claude de doelgroepen, overlap en verschuivingen bepalen. Alleen
 * een voorstel; er gaat niets naar Asana.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const body = (await req.json().catch(() => ({}))) as { week?: unknown };
  const week = typeof body.week === "string" ? body.week : "";
  if (!isDag(week)) return NextResponse.json({ error: "Kies een week (JJJJ-MM-DD)." }, { status: 400, headers });

  let gegevens: Awaited<ReturnType<typeof takenVanWeek>>;
  try {
    gegevens = await takenVanWeek(week);
  } catch (err) {
    return asanaFoutAntwoord(err, "contactdruk/advies", headers);
  }

  try {
    const vandaag = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
    const advies = await vraagAdvies({ taken: gegevens.taken, maandag: gegevens.maandag, vandaag });
    return NextResponse.json({ maandag: gegevens.maandag, advies, taken: gegevens.taken }, { headers });
  } catch (err) {
    if (err instanceof AdviesFout) return NextResponse.json({ error: err.message }, { status: 502, headers });
    console.error("[contactdruk/advies]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het advies kon niet worden gemaakt. Probeer het later opnieuw." }, { status: 502, headers });
  }
}
