import { NextRequest, NextResponse } from "next/server";

import { deltaDecodeer } from "@/lib/enquete-moeheid/codering";
import type { TrackingBestand } from "@/lib/enquete-moeheid/laden";
import { PADEN } from "@/lib/enquete-moeheid/opslag";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord, leesTrackingInfo } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * De lijst met tracking-contacten (bijvoorbeeld DOI+). De pagina leest de CSV
 * zelf en stuurt alleen de contact-ID's, oplopend en als delta (compact).
 * Staat bij de ruwe data en gaat mee weg met "Wis ruwe data".
 */

export const dynamic = "force-dynamic";

const MAX_IDS = 5_000_000;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const body = (await req.json().catch(() => null)) as { ids?: unknown; bestandsnaam?: unknown; overgeslagen?: unknown } | null;
  const delta = body?.ids;
  if (!Array.isArray(delta) || delta.length === 0 || delta.length > MAX_IDS || !delta.every((d) => Number.isInteger(d) && d >= 0)) {
    return NextResponse.json({ error: "Geen geldige contact-ID's gevonden in het bestand." }, { status: 400 });
  }
  const ids = deltaDecodeer(delta as number[]);
  if (ids.some((id, i) => i > 0 && id <= ids[i - 1])) {
    return NextResponse.json({ error: "De contact-ID's moeten uniek en oplopend zijn." }, { status: 400 });
  }
  try {
    const opslag = blobOpslag();
    const bestand: TrackingBestand = {
      v: 1,
      ids: delta as number[],
      aantal: ids.length,
      geuploadOp: new Date().toISOString(),
      bestandsnaam: typeof body?.bestandsnaam === "string" ? body.bestandsnaam.slice(0, 120) : "upload.csv",
      overgeslagen: Number.isInteger(body?.overgeslagen) ? (body!.overgeslagen as number) : 0,
    };
    await opslag.schrijfGz(PADEN.tracking, bestand);
    return NextResponse.json({ tracking: await leesTrackingInfo(opslag) });
  } catch (err) {
    return foutAntwoord(err, "Uploaden");
  }
}

export async function DELETE(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    await blobOpslag().verwijder([PADEN.tracking]);
    return NextResponse.json({ tracking: null });
  } catch (err) {
    return foutAntwoord(err, "Verwijderen");
  }
}
