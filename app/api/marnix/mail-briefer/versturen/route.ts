import { NextRequest, NextResponse } from "next/server";

import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { vandaag } from "@/lib/asana/taak-brief";
import { requireEmail } from "@/lib/api-session";
import { bunnyConfig } from "@/lib/bunny/opslag";
import { maakBriefTaak, type BeeldBestand } from "@/lib/mail-briefer/asana";
import { leesBriefing, ontbreekt, type Beeld } from "@/lib/mail-briefer/brief";
import { haalBeeldOp, isBrieferBeeld } from "@/lib/mail-briefer/header";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Stap 4 van de Mail Briefer: `POST { briefing }` maakt de taak in het
 * Asana-testproject, met de content brief en de beelden als bijlage, in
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

  // Alleen beelden die de briefer zelf op Bunny zette: die haalt de server op voor de bijlagen.
  const bunny = bunnyConfig();
  const ophalen = async (beeld: Beeld | null, welk: string): Promise<BeeldBestand | null | NextResponse> => {
    if (!beeld) return null;
    if (!bunny || !isBrieferBeeld(beeld.url, bunny)) {
      return NextResponse.json({ error: `${welk} komt niet uit de Mail Briefer. Kies het beeld opnieuw in stap 2.` }, { status: 400 });
    }
    try {
      return await haalBeeldOp(beeld.url);
    } catch (err) {
      console.error(`[mail-briefer/versturen] ${welk}:`, err instanceof Error ? err.message : err);
      return NextResponse.json({ error: `${welk} kon niet worden opgehaald. Kies het beeld opnieuw in stap 2.` }, { status: 502 });
    }
  };
  const header = await ophalen(briefing.header, "De header");
  if (header instanceof NextResponse) return header;
  const blokBeelden: (BeeldBestand | null)[] = [];
  for (const [i, beeld] of briefing.blokBeelden.entries()) {
    const bestand = await ophalen(beeld, `Het beeld van blok ${i + 1}`);
    if (bestand instanceof NextResponse) return bestand;
    blokBeelden.push(bestand);
  }

  try {
    const taak = await maakBriefTaak({ token: asanaConfig().token, briefing, door, header, blokBeelden });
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
