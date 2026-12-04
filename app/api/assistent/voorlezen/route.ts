import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { naarStem, spraakAan } from "@/lib/replicate/spraak";
import { MAX_VOORLEES_TEKENS } from "@/lib/assistent/spraak";

/**
 * Een antwoord van de assistent voorlezen: de browser stuurt een stuk tekst
 * (al geknipt en zonder opmaak, zie `lib/assistent/spraak.ts`), wij laten Replicate
 * er een stem van maken en geven het geluid door.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = requireEmail(req);
  if ("error" in auth) return auth.error;
  if (!spraakAan()) {
    return NextResponse.json({ error: "Voorlezen is nog niet ingesteld." }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as { tekst?: unknown };
  const tekst = typeof body.tekst === "string" ? body.tekst.trim() : "";
  if (!tekst) return NextResponse.json({ error: "Geen tekst om voor te lezen." }, { status: 400 });
  if (tekst.length > MAX_VOORLEES_TEKENS) {
    return NextResponse.json({ error: "Te veel tekst in één keer." }, { status: 413 });
  }

  try {
    const { geluid, type } = await naarStem(tekst, req.signal);
    return new Response(geluid, {
      headers: { "Content-Type": type, "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[assistent/voorlezen]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Voorlezen is mislukt. Probeer het nog eens." }, { status: 502 });
  }
}
