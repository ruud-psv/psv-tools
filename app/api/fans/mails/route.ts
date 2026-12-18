import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { doelenVoor } from "@/lib/fans/doelen";
import { leesStand, mailOverzicht } from "@/lib/fans/mails";
import { blobOpslag, isBezig, leesStatus, paden } from "@/lib/fans/store";
import { amsterdamDag } from "@/lib/fans/tijd";

/**
 * Welke mails droegen bij aan Active & Engaged Fans: per mail het bereik en
 * de eerste klikken, per maand en over het seizoen (`lib/fans/mails.ts`).
 * Ingelogd, met toegang tot de pagina. Alleen aantallen.
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const vandaag = amsterdamDag(new Date());
  const seizoen = doelenVoor(vandaag);
  if (!seizoen) {
    return NextResponse.json({ error: `Er zijn nog geen doelen voor het seizoen van ${vandaag}.` }, { status: 404, headers });
  }

  try {
    const [stand, status] = await Promise.all([leesStand(blobOpslag, seizoen.seizoen), leesStatus(blobOpslag, paden.mailsStatus)]);
    return NextResponse.json(
      {
        overzicht: mailOverzicht(stand, seizoen.seizoen),
        status: { lastRunAt: status.lastRunAt, lastError: status.lastError, bezig: isBezig(status) },
      },
      { headers }
    );
  } catch (err) {
    const melding = err instanceof Error ? err.message : String(err);
    console.error(`[fans-mails] ${melding}`);
    return NextResponse.json({ error: `De cijfers per mail konden niet worden gelezen: ${melding}` }, { status: 500, headers });
  }
}
