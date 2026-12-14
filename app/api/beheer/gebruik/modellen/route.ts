import { NextRequest, NextResponse } from "next/server";

import { requireAdmin } from "@/lib/api-admin";
import { PERIODES, type Periode } from "@/lib/gebruik/rapport";
import { gebruikMap } from "@/lib/gebruik/store";
import { leesModelRapport, modelStore } from "@/lib/modellen/gebruik-opslag";
import { readKeuzes } from "@/lib/modellen/store";

/**
 * Beheer > Gebruik > Modelgebruik. Alleen voor admins.
 *
 * GET `?periode=7|30|90`: per tool de prompts, de tokens, welk model antwoordde
 * en wat de plek nu gebruikt volgens de Model garden. Alleen totalen per plek;
 * er zit geen collega in. Bijwerken gaat met de cron van het gebruik
 * (`/api/cron/gebruik`).
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;

  const gevraagd = Number(req.nextUrl.searchParams.get("periode"));
  const periode: Periode = (PERIODES as readonly number[]).includes(gevraagd) ? (gevraagd as Periode) : 30;
  try {
    // Zonder keuzes (storing) toont het rapport het standaardmodel per plek.
    const keuzes = await readKeuzes();
    const { rapport, status } = await leesModelRapport(modelStore(), periode, keuzes);
    return NextResponse.json({ rapport, status, omgeving: gebruikMap() === "gebruik/" ? "productie" : "test" }, { headers: NO_STORE });
  } catch (err) {
    console.error("[beheer/gebruik/modellen] lezen mislukt:", err);
    return NextResponse.json({ error: "Het modelgebruik kon niet worden gelezen. Probeer het opnieuw." }, { status: 500, headers: NO_STORE });
  }
}
