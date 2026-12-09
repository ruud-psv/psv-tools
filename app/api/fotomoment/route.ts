import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isGeldigeEventSlug } from "@/lib/fotomoment/code";
import { valideerEvent } from "@/lib/fotomoment/event";
import { bewaarEvent, bunnyMelding, lijstEvents, verwijderEvent } from "@/lib/fotomoment/opslag";
import { fout, leesJson, ongeldig } from "./hulp";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json({ events: await lijstEvents(), bunnyMelding: bunnyMelding() });
  } catch (err) {
    return fout(err, "Events ophalen mislukt.");
  }
}

/** Aanmaken (`nieuw: true`) of bijwerken; zet meteen de config op Bunny. */
export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const body = await leesJson(req);
  if (!body) return ongeldig();

  const resultaat = valideerEvent(body);
  if ("fout" in resultaat) return NextResponse.json({ error: resultaat.fout }, { status: 400 });
  try {
    return NextResponse.json(await bewaarEvent(resultaat.event, sessie.email, body.nieuw === true));
  } catch (err) {
    return fout(err, "Opslaan mislukt.", 400);
  }
}

export async function DELETE(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const slug = req.nextUrl.searchParams.get("slug");
  if (!isGeldigeEventSlug(slug)) return ongeldig();
  try {
    await verwijderEvent(slug, req.nextUrl.searchParams.get("logboek") === "1");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fout(err, "Verwijderen mislukt.");
  }
}
