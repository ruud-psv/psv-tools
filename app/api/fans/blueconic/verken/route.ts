import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { blueconicApi, blueconicConfig, isBlueconicIngesteld } from "@/lib/fans/blueconic";
import { STANDAARD_STEEKPROEF, verkenBlueconic } from "@/lib/fans/blueconic-verkenning";
import { doelenVoor } from "@/lib/fans/doelen";
import { amsterdamDag } from "@/lib/fans/tijd";

/**
 * Verkenning van BlueConic voor de verdieping op Active & Engaged Fans: staat
 * er ergens via welk platform een fan inlogde? Doorzoekt de segmenten, de
 * eigenschappen en de soorten timeline-events, en laat van een steekproef uit
 * het fansegment zien hoe vol de gevonden eigenschappen zijn
 * (`lib/fans/blueconic-verkenning.ts`). Geen persoonsgegevens en geen SSO-id's.
 *
 * `?aantal=` zet de grootte van de steekproef (standaard 2.000, hooguit 10.000).
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const headers = { "Cache-Control": "no-store, max-age=0" };

  if (!isBlueconicIngesteld()) {
    return NextResponse.json({ ingesteld: false, uitleg: "Zet BLUECONIC_CLIENT_ID en BLUECONIC_CLIENT_SECRET in Vercel." }, { headers });
  }
  const config = blueconicConfig();
  const vandaag = amsterdamDag(new Date());
  const seizoenStart = doelenVoor(vandaag)?.start ?? `${Number(vandaag.slice(0, 4)) - (vandaag.slice(5) < "07-01" ? 1 : 0)}-07-01`;
  const gevraagd = Number(req.nextUrl.searchParams.get("aantal"));
  const aantal = Number.isFinite(gevraagd) && gevraagd > 0 ? Math.min(Math.floor(gevraagd), 10_000) : STANDAARD_STEEKPROEF;

  const begin = Date.now();
  const verkenning = await verkenBlueconic(blueconicApi(config), config, { seizoenStart, aantal });
  return NextResponse.json(
    {
      ingesteld: true,
      host: config.host,
      segmentId: config.segmentId,
      seizoenStart,
      steekproefGrootte: aantal,
      ms: Date.now() - begin,
      ...verkenning,
    },
    { headers }
  );
}
