import { NextRequest, NextResponse } from "next/server";

import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord, overzicht } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Enquêtemoeheid (`/marnix/enquete-moeheid`, alleen admins): alles wat de
 * pagina toont, in één keer. Alleen instellingen, voortgang en aggregaten.
 * Uitleg in `docs/enquete-moeheid.md`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json(await overzicht(blobOpslag()));
  } catch (err) {
    return foutAntwoord(err, "Het overzicht laden");
  }
}
