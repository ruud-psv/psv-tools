import { NextRequest, NextResponse } from "next/server";

import { bunnyConfig } from "@/lib/bunny/opslag";
import { FileflowFout, haalBeeldOp } from "@/lib/fileflow/client";
import { headerKlaarmaken, zetHeaderOpBunny } from "@/lib/mail-briefer/header";
import { alleenAdmins } from "@/lib/marnix/toegang";
import { AfbeeldingFout, MAX_AFBEELDING_BYTES, MAX_KOPIE_BYTES, controleerAfbeelding } from "@/lib/stukken/afbeelding";

/**
 * De header voor de Mail Briefer: `bestand` (een eigen beeld, hooguit 4 MB)
 * of `fileflowId` (een foto uit FileFlow, die haalt de server zelf op).
 * Verkleind tot de breedte van een mail en op Bunny gezet; terug komt het
 * CDN-adres voor het voorbeeld. Bij het versturen gaat hetzelfde beeld als
 * `header.jpg` naar de taak in Asana.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const bunny = bunnyConfig();
  if (!bunny) return NextResponse.json({ error: "Bunny is niet ingesteld; er kan geen header worden opgeslagen." }, { status: 500 });

  const form = await req.formData().catch(() => null);
  const bestand = form?.get("bestand");
  const fileflowId = Number(form?.get("fileflowId"));
  const uitFileflow = Number.isInteger(fileflowId) && fileflowId > 0;
  const metBestand = Boolean(bestand) && typeof bestand !== "string";
  if (!form || (!metBestand && !uitFileflow)) return NextResponse.json({ error: "Geen beeld ontvangen." }, { status: 400 });

  try {
    const { bytes, naam } =
      metBestand && bestand && typeof bestand !== "string"
        ? { bytes: new Uint8Array(await bestand.arrayBuffer()), naam: bestand.name }
        : await haalBeeldOp(fileflowId).then(({ bytes, item }) => ({ bytes, naam: item.name?.trim() || item.filename || `FileFlow ${fileflowId}` }));
    controleerAfbeelding(bytes, metBestand ? MAX_AFBEELDING_BYTES : MAX_KOPIE_BYTES);
    const url = await zetHeaderOpBunny(bunny, await headerKlaarmaken(bytes));
    return NextResponse.json({ header: { url, bron: metBestand ? "upload" : "fileflow", naam: String(naam).slice(0, 200) } });
  } catch (err) {
    if (err instanceof AfbeeldingFout) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof FileflowFout) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[mail-briefer/header]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De header kon niet worden opgeslagen. Probeer het opnieuw." }, { status: 500 });
  }
}
