import { NextRequest, NextResponse } from "next/server";

import { heeftActieveRun, voortgang, wisRuweData } from "@/lib/enquete-moeheid/ophalen";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord, leesJob } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * "Wis ruwe data": alle contact-ID's weg (ontvangers, clicks, afmeldingen,
 * tracking-lijst). De gevonden mailings, de keuzes en de laatste uitkomst
 * (alleen aggregaten) blijven. Na 30 dagen gebeurt dit vanzelf.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function DELETE(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    const opslag = blobOpslag();
    const job = await leesJob(opslag);
    if (heeftActieveRun(job)) {
      return NextResponse.json({ error: "Er loopt nog een run. Stop het ophalen eerst." }, { status: 409 });
    }
    const { staat, bestanden } = await wisRuweData(opslag, job);
    console.info(`[enquete-moeheid] ruwe data gewist: ${bestanden} bestanden`);
    return NextResponse.json({ voortgang: voortgang(staat), bestanden });
  } catch (err) {
    return foutAntwoord(err, "Wissen");
  }
}
