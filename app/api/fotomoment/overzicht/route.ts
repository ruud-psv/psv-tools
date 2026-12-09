import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isGeldigeEventSlug, vatSamen } from "@/lib/fotomoment/code";
import { leesEvent, leesLogboeken } from "@/lib/fotomoment/opslag";
import { fout, ongeldig } from "../hulp";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Per code: foto's, en wat de fan deed (bekeken, promotie, verwijderd), uit het logboek op Bunny. */
export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const slug = req.nextUrl.searchParams.get("slug");
  if (!isGeldigeEventSlug(slug)) return ongeldig();
  try {
    const event = await leesEvent(slug);
    if (!event) return NextResponse.json({ error: "Dit event bestaat niet (meer)." }, { status: 404 });
    const logboeken = await leesLogboeken(event);
    const rijen = event.codes.map((c) => ({
      nummer: c.nummer,
      code: c.code,
      fotos: event.koppelingen[c.code]?.fotos ?? [],
      opgeruimd: event.opgeruimd[c.code] ?? null,
      ...vatSamen(logboeken.get(c.code) ?? null),
      logboek: logboeken.get(c.code)?.gebeurtenissen ?? [],
    }));
    return NextResponse.json({ rijen });
  } catch (err) {
    return fout(err, "Overzicht ophalen mislukt.");
  }
}
