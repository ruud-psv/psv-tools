import { NextRequest, NextResponse } from "next/server";
import { blueconicApi, blueconicBron, blueconicConfig, isBlueconicIngesteld } from "@/lib/fans/blueconic";
import { maileonKlikken } from "@/lib/fans/maileon";
import { fansRun } from "@/lib/fans/run";
import { blobOpslag, isBezig, leesStatus, schrijfStatus } from "@/lib/fans/store";
import { MaileonFout, maileonConfig } from "@/lib/maileon/rapport";
import { chainRemaining, isCronOrSession, startNextRun, startRoute } from "@/lib/ringside/chain";

/**
 * De dagelijkse telling van Active & Engaged Fans (zie `lib/fans/run.ts`).
 *
 * - **Cron** (`vercel.json`, 21.30 uur UTC: 22.30 uur in de winter, 23.30 uur
 *   in de zomer): zo is de dag bijna compleet, en valt de laatste run van een
 *   maand op de laatste dag zelf. Dat moet, omdat BlueConic alleen de meest
 *   recente logindatum bewaart.
 * - **Eerste vulling**: Maileon vanaf 1 juli. Past dat niet in één run, dan
 *   start deze run zelf de volgende.
 * - **BlueConic** leest het hele segment, en dat past niet in één run. Is het
 *   segment niet uit voor de deadline, dan start deze run ook de volgende, die
 *   verdergaat met de cursor van BlueConic.
 *
 * - **Per mail**: is Maileon bij, dan start deze run het inlezen van de klikken
 *   per mail (`/api/fans/mails/inlezen`), dat zelf doorgaat tot het bij is.
 *
 * Toegang: de cron met `CRON_SECRET`, of een ingelogde gebruiker (de knop Nu
 * bijwerken op de pagina).
 *
 * MijnPSV (BlueConic) via de REST API, zodra `BLUECONIC_CLIENT_ID` en
 * `BLUECONIC_CLIENT_SECRET` gezet zijn (`lib/fans/blueconic.ts`). Zonder die
 * twee telt alleen Maileon.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Zolang mag Maileon inlezen; daarna start een volgende run. */
const BUDGET_MS = 200_000;
/** BlueConic moet voor dit moment klaar zijn, met ruimte om op te slaan. */
const DEADLINE_MS = 280_000;
/** Het slot loopt iets langer dan een run mag duren. */
const SLOT_MS = 300_000;
const DEFAULT_CHAIN = 30;
const MAX_CHAIN = 60;

export async function GET(req: NextRequest) {
  if (!isCronOrSession(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const status = await leesStatus(blobOpslag);
  if (isBezig(status)) return NextResponse.json({ error: "Er loopt al een telling." }, { status: 409, headers });
  await schrijfStatus(blobOpslag, { ...status, runningUntil: new Date(Date.now() + SLOT_MS).toISOString() });

  try {
    const begin = Date.now();
    const blueconic = isBlueconicIngesteld() ? blueconicConfig() : null;
    const verslag = await fansRun({
      opslag: blobOpslag,
      maileon: maileonKlikken(maileonConfig()),
      mijnpsv: blueconic ? blueconicBron(blueconicApi(blueconic), blueconic, { deadline: () => begin + DEADLINE_MS }) : null,
      nu: new Date(),
      budgetMs: BUDGET_MS,
    });
    const bc = verslag.mijnpsv;
    const mijnpsvFout = bc && "fout" in bc ? `MijnPSV: ${bc.fout}` : null;
    const mijnpsvVerder = Boolean(bc && "klaar" in bc && !bc.klaar && bc.dezeRun > 0);
    await schrijfStatus(blobOpslag, {
      runs: status.runs + 1,
      lastRunAt: new Date().toISOString(),
      lastError: mijnpsvFout,
      runningUntil: null,
    });
    console.info(
      `[fans] ${verslag.vandaag}: Maileon ${verslag.maileon.dagen.length} dagen (tot ${verslag.maileon.tot ?? "–"}), ` +
        `${verslag.maileon.klaar ? "bij" : "nog niet bij"}` +
        (bc && "klaar" in bc ? `; BlueConic ${bc.gelezen} van ${bc.totaal ?? "?"} profielen${bc.klaar ? ", klaar" : ", gaat verder"}` : "") +
        (mijnpsvFout ? `; ${mijnpsvFout}` : "")
    );

    // Maileon of BlueConic nog niet af: de volgende run starten, zolang er voortgang is.
    const maileonVerder = !verslag.maileon.klaar && verslag.maileon.dagen.length > 0;
    const remaining = chainRemaining(req.nextUrl.searchParams.get("chain"), DEFAULT_CHAIN, MAX_CHAIN);
    const chained = (maileonVerder || mijnpsvVerder) && remaining > 0 ? await startNextRun(req, remaining - 1, "fans") : false;

    // Is Maileon bij, dan de klikken per mail (lib/fans/mails.ts). Loopt dat al, dan geeft het 409 en is het ook goed.
    const mails = verslag.maileon.klaar ? await startRoute(req, "/api/fans/mails/inlezen", "fans") : false;

    return NextResponse.json({ ...verslag, chained, mails }, { headers });
  } catch (err) {
    const melding = err instanceof Error ? err.message : String(err);
    // Een fout van Maileon is 502; een ontbrekende instelling of doelen aan onze kant 500.
    const code = err instanceof MaileonFout ? 502 : 500;
    console.error(`[fans] snapshot: ${melding}`);
    await schrijfStatus(blobOpslag, { ...status, lastError: melding, runningUntil: null }).catch(() => {});
    return NextResponse.json({ error: melding }, { status: code, headers });
  }
}
