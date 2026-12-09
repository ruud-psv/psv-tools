import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isGeldigeEventSlug } from "@/lib/fotomoment/code";
import { isVoorbij } from "@/lib/fotomoment/event";
import { leesEvent, ruimOngebruiktOp } from "@/lib/fotomoment/opslag";
import { fout, leesJson, ongeldig } from "../hulp";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Na de einddatum: foto's van codes die nooit zijn geopend, verwijderen. */
export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const body = await leesJson(req);
  if (!body || !isGeldigeEventSlug(body.slug)) return ongeldig();
  try {
    const event = await leesEvent(body.slug);
    if (!event) return NextResponse.json({ error: "Dit event bestaat niet (meer)." }, { status: 404 });
    if (!isVoorbij(event.einde, new Date())) {
      return NextResponse.json({ error: "Dit kan pas na de einddatum." }, { status: 400 });
    }
    const { aantal } = await ruimOngebruiktOp(event);
    return NextResponse.json({ aantal });
  } catch (err) {
    return fout(err, "Opruimen mislukt.");
  }
}
