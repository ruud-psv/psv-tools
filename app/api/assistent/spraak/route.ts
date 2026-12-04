import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { naarTekst, spraakAan } from "@/lib/replicate/spraak";
import { MAX_OPNAME_BYTES } from "@/lib/assistent/spraak";

/**
 * Praten tegen de assistent: de browser stuurt een opname, wij geven de
 * tekst terug. Die komt in het invoerveld, zodat je hem kunt nakijken voor
 * je hem verstuurt. De opname wordt niet bewaard.
 *
 * GET zegt of spraak aanstaat (er is een Replicate-token), zodat de knoppen alleen
 * verschijnen als ze werken.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SOORTEN: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-m4a": "m4a",
};

export async function GET(req: NextRequest) {
  const auth = requireEmail(req);
  if ("error" in auth) return auth.error;
  return NextResponse.json({ aan: spraakAan() });
}

export async function POST(req: NextRequest) {
  const auth = requireEmail(req);
  if ("error" in auth) return auth.error;
  if (!spraakAan()) {
    return NextResponse.json({ error: "Spraak is nog niet ingesteld." }, { status: 503 });
  }

  const form = await req.formData().catch(() => null);
  const opname = form?.get("opname");
  if (!(opname instanceof Blob) || opname.size === 0) {
    return NextResponse.json({ error: "Geen opname ontvangen." }, { status: 400 });
  }
  if (opname.size > MAX_OPNAME_BYTES) {
    return NextResponse.json({ error: "De opname is te lang. Probeer het in kortere stukken." }, { status: 413 });
  }
  const soort = opname.type.split(";")[0];
  const extensie = SOORTEN[soort];
  if (!extensie) {
    return NextResponse.json({ error: "Deze browser neemt op in een vorm die we niet kennen." }, { status: 415 });
  }

  try {
    const tekst = await naarTekst(opname, `opname.${extensie}`, req.signal);
    if (!tekst) return NextResponse.json({ error: "Ik heb niets verstaan. Probeer het nog eens." }, { status: 422 });
    return NextResponse.json({ tekst });
  } catch (err) {
    console.error("[assistent/spraak]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Omzetten naar tekst is mislukt. Probeer het nog eens." }, { status: 502 });
  }
}
