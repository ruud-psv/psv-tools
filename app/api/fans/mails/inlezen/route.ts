import { NextRequest, NextResponse } from "next/server";
import { maileonKlikken } from "@/lib/fans/maileon";
import { mailInfoPerId, mailInfoUitMaileon, mailsRun } from "@/lib/fans/mails";
import { blobOpslag, isBezig, leesStatus, paden, schrijfStatus } from "@/lib/fans/store";
import { maileonGet } from "@/lib/maileon/dm-performance";
import { MaileonFout, maileonConfig } from "@/lib/maileon/rapport";
import { chainRemaining, isCronOrSession, startNextRun } from "@/lib/ringside/chain";

/**
 * Leest de klikken per mail in voor Active & Engaged Fans: bereik en eerste
 * klik per mail (`lib/fans/mails.ts`). Los van de telling, met een eigen slot.
 *
 * - **Na de telling**: `/api/fans/snapshot` start deze route zelf zodra hij
 *   Maileon heeft ingelezen, 's avonds en na Nu bijwerken.
 * - **Cron** (`vercel.json`, 04.40 uur UTC): vangnet voor wat de avond ervoor
 *   bleef liggen.
 * - **Eerste vulling**: alles vanaf 1 juli. Past dat niet in één run, dan
 *   start deze run zelf de volgende. Een run bewaart elke minuut wat hij las.
 *
 * Toegang: de cron met `CRON_SECRET`, of een ingelogde gebruiker.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Zolang mag Maileon inlezen; daarna start een volgende run. */
const BUDGET_MS = 220_000;
const SLOT_MS = 300_000;
const DEFAULT_CHAIN = 40;
const MAX_CHAIN = 80;

export async function GET(req: NextRequest) {
  if (!isCronOrSession(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const status = await leesStatus(blobOpslag, paden.mailsStatus);
  if (isBezig(status)) return NextResponse.json({ error: "De mails worden al ingelezen." }, { status: 409, headers });
  await schrijfStatus(blobOpslag, { ...status, runningUntil: new Date(Date.now() + SLOT_MS).toISOString() }, paden.mailsStatus);

  try {
    const config = maileonConfig();
    const get = maileonGet(config.apiKey);
    const verslag = await mailsRun({
      opslag: blobOpslag,
      maileon: maileonKlikken(config),
      mailInfo: (vanaf) => mailInfoUitMaileon(get, vanaf),
      mailNaam: (id) => mailInfoPerId(get, id),
      nu: new Date(),
      budgetMs: BUDGET_MS,
    });
    await schrijfStatus(
      blobOpslag,
      { runs: status.runs + 1, lastRunAt: new Date().toISOString(), lastError: verslag.namenFout ? `Namen: ${verslag.namenFout}` : null, runningUntil: null },
      paden.mailsStatus
    );
    console.info(`[fans-mails] ${verslag.vandaag}: ${verslag.dagen.length} dagen, tot ${verslag.tot ?? "–"}${verslag.klaar ? ", bij" : ", gaat verder"}`);

    const verder = !verslag.klaar && verslag.dagen.length > 0;
    const remaining = chainRemaining(req.nextUrl.searchParams.get("chain"), DEFAULT_CHAIN, MAX_CHAIN);
    const chained = verder && remaining > 0 ? await startNextRun(req, remaining - 1, "fans-mails") : false;
    return NextResponse.json({ ...verslag, chained }, { headers });
  } catch (err) {
    const melding = err instanceof Error ? err.message : String(err);
    const code = err instanceof MaileonFout ? 502 : 500;
    console.error(`[fans-mails] ${melding}`);
    await schrijfStatus(blobOpslag, { ...status, lastError: melding, runningUntil: null }, paden.mailsStatus).catch(() => {});
    return NextResponse.json({ error: melding }, { status: code, headers });
  }
}
