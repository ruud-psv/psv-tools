import { NextRequest, NextResponse } from "next/server";

import { bunnyConfig } from "@/lib/bunny/opslag";
import { beeldKlaarmaken, zetBeeldOpBunny } from "@/lib/mail-briefer/header";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { AfbeeldingFout, MAX_AFBEELDING_BYTES, controleerAfbeelding } from "@/lib/stukken/afbeelding";

/**
 * Een eigen beeld voor de Mail Briefer: de header, of bij Pre-match het beeld
 * van een blok. `bestand` (hooguit 4 MB) wordt verkleind tot de breedte van
 * een mail en op Bunny gezet; terug komt het CDN-adres voor het voorbeeld.
 * Bij het versturen gaat hetzelfde beeld als `header.jpg` of `blok-1.jpg`, …
 * naar de taak in Asana.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const bunny = bunnyConfig();
  if (!bunny) return NextResponse.json({ error: "Bunny is niet ingesteld; er kan geen beeld worden opgeslagen." }, { status: 500 });

  const form = await req.formData().catch(() => null);
  const bestand = form?.get("bestand");
  if (!bestand || typeof bestand === "string") return NextResponse.json({ error: "Geen beeld ontvangen." }, { status: 400 });

  try {
    const bytes = new Uint8Array(await bestand.arrayBuffer());
    controleerAfbeelding(bytes, MAX_AFBEELDING_BYTES);
    const url = await zetBeeldOpBunny(bunny, await beeldKlaarmaken(bytes));
    return NextResponse.json({ beeld: { url, naam: String(bestand.name || "Eigen beeld").slice(0, 200) } });
  } catch (err) {
    if (err instanceof AfbeeldingFout) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[mail-briefer/beeld]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het beeld kon niet worden opgeslagen. Probeer het opnieuw." }, { status: 500 });
  }
}
