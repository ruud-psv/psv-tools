import { NextRequest, NextResponse } from "next/server";

import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { vandaag } from "@/lib/asana/taak-brief";
import { requireEmail } from "@/lib/api-session";
import { bunnyConfig } from "@/lib/bunny/opslag";
import { maakBriefTaak, type HeaderBestand } from "@/lib/mail-briefer/asana";
import { leesBriefing, ontbreekt } from "@/lib/mail-briefer/brief";
import { haalHeaderOp, isBrieferHeader } from "@/lib/mail-briefer/header";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Stap 4 van de Mail Briefer: `POST { briefing }` maakt de taak in het
 * Asana-testproject, met de content brief en de header als bijlage, in
 * "Nieuwe aanvraag". Daar pakt de automaat hem op (concept in Maileon,
 * reactie met de voorbeeldlink). Schrijft naar Asana, dus alleen voor admins
 * en alleen met een complete briefing.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const wie = requireEmail(req);
  const door = "error" in wie ? sessie.email : wie.name?.trim() || sessie.email;

  const body = ((await req.json().catch(() => null)) ?? {}) as { briefing?: unknown };
  const briefing = leesBriefing(body.briefing);
  const mist = [...ontbreekt(briefing, "campagne", vandaag()), ...ontbreekt(briefing, "vormgeving")];
  if (mist.length) return NextResponse.json({ error: `De briefing is nog niet compleet: ${mist.join(" ")}` }, { status: 400 });

  let header: HeaderBestand | null = null;
  if (briefing.header) {
    const bunny = bunnyConfig();
    if (!bunny || !isBrieferHeader(briefing.header.url, bunny)) {
      return NextResponse.json({ error: "Deze header komt niet uit de Mail Briefer. Kies hem opnieuw in stap 2." }, { status: 400 });
    }
    try {
      header = await haalHeaderOp(briefing.header.url);
    } catch (err) {
      console.error("[mail-briefer/versturen] header:", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "De header kon niet worden opgehaald. Kies hem opnieuw in stap 2." }, { status: 502 });
    }
  }

  try {
    const taak = await maakBriefTaak({ token: asanaConfig().token, briefing, door, header });
    console.info(`[mail-briefer] taak ${taak.gid} gemaakt in het testproject`);
    return NextResponse.json({ taak });
  } catch (err) {
    if (err instanceof AsanaConfigError) return NextResponse.json({ error: err.message }, { status: 500 });
    if (err instanceof AsanaFout) {
      console.error(`[mail-briefer/versturen] Asana ${err.status}: ${err.message}`);
      return NextResponse.json({ error: `Asana gaf een fout (${err.status}): ${err.message}` }, { status: 502 });
    }
    console.error("[mail-briefer/versturen]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Asana is niet bereikbaar. Probeer het opnieuw." }, { status: 502 });
  }
}
