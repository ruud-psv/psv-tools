import { NextRequest, NextResponse } from "next/server";

import { enqueteMaileon, enqueteSleutel } from "@/lib/enquete-moeheid/maileon";
import type { MailingsBestand } from "@/lib/enquete-moeheid/ophalen";
import { PADEN } from "@/lib/enquete-moeheid/opslag";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord } from "@/lib/enquete-moeheid/server";
import { controleerZoekInvoer, zoekMailings } from "@/lib/enquete-moeheid/zoeken";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Stap 1: de enquête- en onderzoeksmails zoeken in Maileon. Bewaart de lijst
 * met de include-keuzes; eerder uitgevinkte mailings blijven uitgevinkt.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const invoer = controleerZoekInvoer(await req.json().catch(() => null));
  if (typeof invoer === "string") return NextResponse.json({ error: invoer }, { status: 400 });

  try {
    const opslag = blobOpslag();
    const vorige = await opslag.leesJson<MailingsBestand>(PADEN.mailings);
    const api = enqueteMaileon(enqueteSleutel());
    const uitkomst = await zoekMailings(api, invoer, vorige?.mailings ?? []);
    const bestand: MailingsBestand = {
      zoek: invoer,
      gezochtOp: new Date().toISOString(),
      verstuurd: uitkomst.verstuurd,
      meldingen: uitkomst.meldingen,
      mailings: uitkomst.mailings,
    };
    await opslag.schrijfJson(PADEN.mailings, bestand);
    return NextResponse.json(bestand);
  } catch (err) {
    return foutAntwoord(err, "Zoeken");
  }
}
