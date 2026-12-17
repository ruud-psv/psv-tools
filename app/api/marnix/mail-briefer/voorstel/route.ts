import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { VoorstelFout, leesVoorstelInvoer, vraagVoorstel } from "@/lib/mail-briefer/voorstel";

/**
 * Het voorstel in stap 1 van de Mail Briefer: uit wat de collega over de mail
 * vertelt een exploitatie, opt-in, template en naam (`lib/mail-briefer/voorstel.ts`).
 * De lijsten stuurt de pagina mee, zoals ze uit `opties` kwamen; Claude kiest
 * alleen daaruit. Maakt niets aan.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const invoer = leesVoorstelInvoer(await req.json().catch(() => null));
  if ("fout" in invoer) return NextResponse.json({ error: invoer.fout }, { status: 400 });

  try {
    return NextResponse.json({ voorstel: await vraagVoorstel(invoer) });
  } catch (err) {
    if (err instanceof VoorstelFout) return NextResponse.json({ error: err.message }, { status: 502 });
    console.error("[mail-briefer/voorstel]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het voorstel met Claude is mislukt. Probeer het opnieuw, of vul de velden zelf in." }, { status: 502 });
  }
}
