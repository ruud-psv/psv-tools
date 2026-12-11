import { NextRequest, NextResponse } from "next/server";
import { requireEmail } from "@/lib/api-session";
import { isFotoId, isGeldigeEventSlug, normaliseerCode, type CodeFoto } from "@/lib/fotomoment/code";
import { koppel } from "@/lib/fotomoment/opslag";
import { trackServer } from "@/lib/gebruik/server";
import { fout, leesJson, ongeldig } from "../hulp";

export const runtime = "nodejs";

function leesFotos(ruw: unknown): CodeFoto[] | null {
  if (!Array.isArray(ruw) || ruw.length > 40) return null;
  const fotos: CodeFoto[] = [];
  for (const f of ruw) {
    const { id, breedte, hoogte } = (f ?? {}) as Record<string, unknown>;
    if (!isFotoId(id) || !Number.isInteger(breedte) || !Number.isInteger(hoogte)) return null;
    fotos.push({ id, breedte: breedte as number, hoogte: hoogte as number });
  }
  return fotos;
}

/** Legt vast welke foto's bij een code horen. Een lege lijst ontkoppelt de code. */
export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;
  const body = await leesJson(req);
  const code = normaliseerCode(body?.code);
  const fotos = leesFotos(body?.fotos);
  if (!body || !isGeldigeEventSlug(body.slug) || !code || !fotos) return ongeldig();
  try {
    const event = await koppel(body.slug, code, fotos, sessie.email);
    if (fotos.length > 0) trackServer(req, "fotos_gekoppeld", { tool: "/dashboard/fotomoment" });
    return NextResponse.json({ koppeling: event.koppelingen[code] ?? null });
  } catch (err) {
    return fout(err, "Koppelen mislukt.");
  }
}
