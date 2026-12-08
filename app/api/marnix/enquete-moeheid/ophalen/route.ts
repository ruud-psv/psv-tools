import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { enqueteMaileon, enqueteSleutel } from "@/lib/enquete-moeheid/maileon";
import { draaiRun, heeftActieveRun, startJob, voortgang, type MailingsBestand } from "@/lib/enquete-moeheid/ophalen";
import { PADEN } from "@/lib/enquete-moeheid/opslag";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord, leesJob, magDraaien } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { chainRemaining, startNextRun } from "@/lib/ringside/chain";

/**
 * Stap 2: de data ophalen (zie `lib/enquete-moeheid/ophalen.ts`).
 *
 * POST `{ actie: "start" }` zet de job klaar en start de eerste run;
 * `{ actie: "stop" }` laat de lopende run netjes stoppen. GET is de run zelf:
 * hij werkt ruim vier minuten en start dan zijn opvolger, tot alles binnen is.
 * `?chain=` begrenst het aantal vervolgruns (zoals bij Ringside).
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BUDGET_MS = 240_000;
const STANDAARD_KETTING = 200;
const MAX_KETTING = 500;
const LABEL = "enquete-moeheid/ophalen";

export async function GET(req: NextRequest) {
  if (!(await magDraaien(req))) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });
  const ketting = chainRemaining(req.nextUrl.searchParams.get("chain"), STANDAARD_KETTING, MAX_KETTING);
  try {
    const opslag = blobOpslag();
    const api = enqueteMaileon(enqueteSleutel());
    const uitkomst = await draaiRun({ api, opslag, runId: randomUUID(), budgetMs: BUDGET_MS });
    if (uitkomst.status === "bezet") return NextResponse.json({ error: "Er loopt al een run." }, { status: 409 });
    let volgende = false;
    if (uitkomst.meerWerk && ketting > 0) volgende = await startNextRun(req, ketting - 1, LABEL);
    console.info(`[${LABEL}] run klaar: ${uitkomst.status}${uitkomst.meerWerk ? (volgende ? ", volgende gestart" : ", geen volgende gestart") : ""}`);
    return NextResponse.json({ ...uitkomst, volgende });
  } catch (err) {
    return foutAntwoord(err, "Ophalen");
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const body = (await req.json().catch(() => null)) as { actie?: unknown } | null;
  const opslag = blobOpslag();

  try {
    if (body?.actie === "stop") {
      await opslag.schrijfJson(PADEN.stop, { gestopt: true, op: new Date().toISOString() });
      const job = await leesJob(opslag);
      // Loopt er geen run, dan meteen; anders stopt de run zelf bij de volgende controle.
      if (job.status === "bezig" && !heeftActieveRun(job)) {
        job.status = "gestopt";
        await opslag.schrijfJson(PADEN.job, job);
      }
      return NextResponse.json({ voortgang: voortgang(job) });
    }
    if (body?.actie !== "start") return NextResponse.json({ error: "Onbekende actie." }, { status: 400 });

    enqueteSleutel();
    const bestand = await opslag.leesJson<MailingsBestand>(PADEN.mailings);
    if (!bestand || !bestand.mailings.some((m) => m.include)) {
      return NextResponse.json({ error: "Zoek eerst mailings en vink er minstens één aan." }, { status: 409 });
    }
    const job = await leesJob(opslag);
    if (heeftActieveRun(job)) {
      return NextResponse.json({ error: "Er loopt al een run. Wacht tot die klaar is, of stop hem eerst." }, { status: 409 });
    }
    const nieuw = startJob(job, bestand, new Date());
    await opslag.schrijfJson(PADEN.stop, { gestopt: false });
    await opslag.schrijfJson(PADEN.job, nieuw);
    let gestart = false;
    if (nieuw.status === "bezig") gestart = await startNextRun(req, STANDAARD_KETTING, LABEL);
    return NextResponse.json({ voortgang: voortgang(nieuw), gestart });
  } catch (err) {
    return foutAntwoord(err, "Starten");
  }
}
