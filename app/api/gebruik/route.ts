import { NextRequest, NextResponse } from "next/server";

import { requireEmail } from "@/lib/api-session";
import { blobGebruikStore } from "@/lib/gebruik/store";
import { MAX_PER_BATCH, registreer, type Melding } from "@/lib/gebruik/vastleggen";

/**
 * Ontvangt de events uit de browser (`lib/gebruik/client.ts`): paginaweergaven
 * en `track()`. Alleen voor ingelogde collega's; het sessiecookie gaat mee,
 * ook met `sendBeacon`. Staat meten uit (Beheer > Gebruik), dan wordt niets
 * bewaard. Antwoordt altijd 204 als de sessie klopt: meten mag in de browser
 * nooit een fout geven.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const sessie = requireEmail(req);
  if ("error" in sessie) return sessie.error;

  const body = (await req.json().catch(() => null)) as { events?: unknown } | null;
  const ruw = Array.isArray(body?.events) ? body.events.slice(0, MAX_PER_BATCH) : [];
  const meldingen: Melding[] = ruw
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object" && !Array.isArray(e))
    .map((e) => ({ naam: e.naam, pad: e.pad, eig: e.eig }));

  if (meldingen.length > 0) {
    try {
      await registreer({ store: blobGebruikStore() }, { email: sessie.email, bron: "browser" }, meldingen);
    } catch (err) {
      console.warn("[gebruik] Events bewaren mislukt:", err instanceof Error ? err.message : err);
    }
  }
  return new NextResponse(null, { status: 204 });
}
