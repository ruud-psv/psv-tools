import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isFotoId, isGeldigeEventSlug, normaliseerCode } from "@/lib/fotomoment/code";
import { leesFoto, MAX_FOTO_BYTES, uploadFoto } from "@/lib/fotomoment/opslag";
import { fout, ongeldig } from "../hulp";

export const runtime = "nodejs";

/** Eén foto uploaden: de body is de JPEG zelf (al verkleind in de browser). */
export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const slug = req.nextUrl.searchParams.get("slug");
  const code = normaliseerCode(req.nextUrl.searchParams.get("code"));
  if (!isGeldigeEventSlug(slug) || !code) return ongeldig();
  if (Number(req.headers.get("content-length") ?? "0") > MAX_FOTO_BYTES) {
    return NextResponse.json({ error: "Deze foto is te groot." }, { status: 413 });
  }
  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    return NextResponse.json({ id: await uploadFoto(slug, code, bytes) });
  } catch (err) {
    return fout(err, "Uploaden mislukt.");
  }
}

/** Een foto bekijken in PSV Tools, bijvoorbeeld om er een voor promotie te kiezen. */
export async function GET(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const p = req.nextUrl.searchParams;
  const slug = p.get("slug");
  const code = normaliseerCode(p.get("code"));
  const id = p.get("id");
  if (!isGeldigeEventSlug(slug) || !code || !isFotoId(id)) return ongeldig();
  try {
    const beeld = await leesFoto(slug, code, id);
    if (!beeld) return NextResponse.json({ error: "Foto niet gevonden." }, { status: 404 });
    return new NextResponse(beeld, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=600",
        "Content-Disposition": p.get("download") === "1" ? `attachment; filename="${slug}-${code}-${id}.jpg"` : "inline",
      },
    });
  } catch (err) {
    return fout(err, "Foto ophalen mislukt.");
  }
}
