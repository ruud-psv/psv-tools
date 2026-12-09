import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isGeldigeEventSlug } from "@/lib/fotomoment/code";
import { drukkerCsv } from "@/lib/fotomoment/event";
import { importeerCodes, leesEvent, maakNieuweCodes } from "@/lib/fotomoment/opslag";
import { fout, leesJson, ongeldig } from "../hulp";

export const runtime = "nodejs";

/** Het bestand voor de drukker: nummer, code en de link achter de QR-code. */
export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const slug = req.nextUrl.searchParams.get("slug");
  if (!isGeldigeEventSlug(slug)) return ongeldig();
  const event = await leesEvent(slug);
  if (!event) return NextResponse.json({ error: "Dit event bestaat niet (meer)." }, { status: 404 });
  return new NextResponse(drukkerCsv(event), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kaartjes-${slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const body = await leesJson(req);
  if (!body || !isGeldigeEventSlug(body.slug)) return ongeldig();
  try {
    // Een lijst van buiten (CSV), of zelf maken.
    if (Array.isArray(body.codes)) {
      const codes = body.codes.map((c) => {
        const r = (c ?? {}) as Record<string, unknown>;
        return { code: String(r.code ?? ""), nummer: typeof r.nummer === "number" ? r.nummer : null };
      });
      return NextResponse.json(await importeerCodes(body.slug, codes, body.ondanks === true));
    }
    return NextResponse.json({ event: await maakNieuweCodes(body.slug, Number(body.aantal)) });
  } catch (err) {
    return fout(err, "Codes maken mislukt.", 400);
  }
}
