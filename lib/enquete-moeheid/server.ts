import { NextRequest, NextResponse } from "next/server";

import { getAccess } from "@/lib/access-store";
import { verifySession } from "@/lib/auth";
import { MaileonFout } from "@/lib/maileon/rapport";

import { MaileonSleutelFout } from "./maileon";
import { isGestopt, isVerlopen, legeJob, voortgang, wisRuweData, type JobStaat, type MailingsBestand, type Voortgang } from "./ophalen";
import type { TrackingBestand } from "./laden";
import { PADEN, type Opslag } from "./opslag";
import type { AnalyseResultaat } from "./types";

/**
 * Gedeeld door de routes onder `/api/marnix/enquete-moeheid`. Wat naar de
 * pagina gaat, staat in `Overzicht`: instellingen, voortgang en aggregaten,
 * nooit contact-ID's of de API-sleutel.
 */

export interface TrackingInfo {
  aantal: number;
  geuploadOp: string;
  bestandsnaam: string;
  overgeslagen: number;
}

export interface Overzicht {
  sleutel: { ingesteld: boolean; naam: string | null };
  zoek: MailingsBestand | null;
  voortgang: Voortgang;
  /** Mailing-ID's die al zijn opgehaald. */
  opgehaald: number[];
  gestopt: boolean;
  tracking: TrackingInfo | null;
  resultaat: AnalyseResultaat | null;
  /** Ruwe data was ouder dan de bewaartermijn en is net gewist. */
  verlopenGewist: boolean;
}

/** Welke sleutel er gebruikt wordt (alleen de naam, nooit de waarde). */
export function sleutelInfo(env: Record<string, string | undefined> = process.env): Overzicht["sleutel"] {
  if (env.MAILEON_API_KEY_ENQUETE?.trim()) return { ingesteld: true, naam: "MAILEON_API_KEY_ENQUETE" };
  if (env.MAILEON_API_KEY?.trim()) return { ingesteld: true, naam: "MAILEON_API_KEY" };
  return { ingesteld: false, naam: null };
}

export async function leesJob(opslag: Opslag): Promise<JobStaat> {
  return (await opslag.leesJson<JobStaat>(PADEN.job)) ?? legeJob();
}

export async function leesTrackingInfo(opslag: Opslag): Promise<TrackingInfo | null> {
  const t = await opslag.leesGz<TrackingBestand>(PADEN.tracking);
  return t ? { aantal: t.aantal, geuploadOp: t.geuploadOp, bestandsnaam: t.bestandsnaam, overgeslagen: t.overgeslagen } : null;
}

export async function overzicht(opslag: Opslag): Promise<Overzicht> {
  let job = await leesJob(opslag);
  let verlopenGewist = false;
  // Bewaartermijn: wie de pagina opent na 30 dagen, ruimt de ruwe data op.
  if (isVerlopen(job) && !voortgang(job).loopt) {
    job = (await wisRuweData(opslag, job)).staat;
    verlopenGewist = true;
  }
  const [zoek, gestopt, tracking, resultaat] = await Promise.all([
    opslag.leesJson<MailingsBestand>(PADEN.mailings),
    isGestopt(opslag),
    leesTrackingInfo(opslag),
    opslag.leesJson<AnalyseResultaat>(PADEN.resultaat),
  ]);
  return {
    sleutel: sleutelInfo(),
    zoek,
    voortgang: voortgang(job),
    opgehaald: Object.keys(job.klaar).map(Number),
    gestopt,
    tracking,
    resultaat,
    verlopenGewist,
  };
}

/** De cron of een vervolgrun met het gedeelde geheim, of een ingelogde admin. */
export async function magDraaien(req: NextRequest): Promise<boolean> {
  const geheim = process.env.CRON_SECRET;
  if (geheim) {
    if (req.headers.get("authorization") === `Bearer ${geheim}`) return true;
    if (req.headers.get("x-cron-secret") === geheim) return true;
  }
  const cookie = req.cookies.get("psv_session")?.value;
  const sessie = cookie ? verifySession(cookie) : null;
  return Boolean(sessie && (await getAccess(sessie.email)).isAdmin);
}

/** Een fout als antwoord, zonder interne details als het geen bekende fout is. */
export function foutAntwoord(err: unknown, label: string): NextResponse {
  if (err instanceof MaileonSleutelFout) return NextResponse.json({ error: err.message }, { status: 500 });
  if (err instanceof MaileonFout) return NextResponse.json({ error: `Maileon: ${err.message}` }, { status: 502 });
  const melding = err instanceof Error ? err.message : String(err);
  console.error(`[enquete-moeheid] ${label}: ${melding}`);
  return NextResponse.json({ error: `${label} mislukte: ${melding}` }, { status: 500 });
}
