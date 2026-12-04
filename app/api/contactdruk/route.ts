import { NextRequest, NextResponse } from "next/server";

import { requireEmail } from "@/lib/api-session";
import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { kalenderTaken, maandRaster, productiebordConfig } from "@/lib/asana/kalender";

/**
 * De e-mails uit het Asana-productiebord voor de pagina Contactdruk
 * (`/dashboard/contactdruk`), voor één maand: `?maand=JJJJ-MM`. Alleen
 * ingelogd en voor wie de pagina mag zien (`API_PAGES` in `lib/access.ts`).
 * Leest alleen; er gaat niets naar Asana.
 */

export const dynamic = "force-dynamic";

const MAAND = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  const maand = req.nextUrl.searchParams.get("maand") ?? "";
  if (!MAAND.test(maand)) return NextResponse.json({ error: "Kies een maand (JJJJ-MM)." }, { status: 400, headers });

  try {
    const { token } = asanaConfig();
    const project = productiebordConfig();
    const { van, tot } = maandRaster(maand);
    const taken = await kalenderTaken({ token, project, van, tot });
    return NextResponse.json({ maand, van, tot, taken, opgehaaldOm: new Date().toISOString() }, { headers });
  } catch (err) {
    if (err instanceof AsanaConfigError) return NextResponse.json({ error: err.message }, { status: 500, headers });
    if (err instanceof AsanaFout) {
      console.error(`[contactdruk] Asana ${err.status}: ${err.message}`);
      return NextResponse.json({ error: `Asana gaf een fout (${err.status}): ${err.message}` }, { status: 502, headers });
    }
    console.error("[contactdruk] Asana niet bereikbaar:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Asana is niet bereikbaar." }, { status: 502, headers });
  }
}
