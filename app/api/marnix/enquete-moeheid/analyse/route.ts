import { NextRequest, NextResponse } from "next/server";

import { analyseer, leesInstellingen } from "@/lib/enquete-moeheid/analyse";
import { laadAnalyseInvoer } from "@/lib/enquete-moeheid/laden";
import type { MailingsBestand } from "@/lib/enquete-moeheid/ophalen";
import { PADEN } from "@/lib/enquete-moeheid/opslag";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord, leesJob } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Stap 3: de analyse, op de server (miljoenen ontvangers). Bewaart en geeft
 * alleen aggregaten terug: tabellen, grafiekdata, regressie en dekking.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const instellingen = leesInstellingen(await req.json().catch(() => ({})));

  try {
    const opslag = blobOpslag();
    const bestand = await opslag.leesJson<MailingsBestand>(PADEN.mailings);
    if (!bestand) return NextResponse.json({ error: "Zoek eerst mailings." }, { status: 409 });
    const job = await leesJob(opslag);
    const invoer = await laadAnalyseInvoer(opslag, bestand, job);
    if (invoer.data.length === 0) {
      return NextResponse.json({ error: "Er is nog geen data van de aangevinkte mailings. Haal eerst de data op." }, { status: 409 });
    }
    const resultaat = analyseer(invoer, instellingen);
    await opslag.schrijfJson(PADEN.resultaat, resultaat);
    return NextResponse.json(resultaat);
  } catch (err) {
    return foutAntwoord(err, "De analyse");
  }
}
