import { NextRequest, NextResponse } from "next/server";

import { requireAdmin } from "@/lib/api-admin";
import { BEWAAR_RUW_DAGEN, STANDAARD_TERUG, werkBij } from "@/lib/gebruik/bijwerken";
import { blobGebruikStore } from "@/lib/gebruik/store";
import { modelStore, werkModelgebruikBij } from "@/lib/modellen/gebruik-opslag";
import { heeftGeheim } from "@/lib/notify/auth";

/**
 * Telt de gemeten events en het modelgebruik op tot uren en dagen voor Beheer >
 * Gebruik, en ruimt 's nachts op. Elk kwartier via Vercel Cron. Zie
 * `docs/gebruik.md`.
 *
 * Toegang: `Authorization: Bearer <CRON_SECRET>` (of `x-cron-secret`), of een
 * admin met een sessie (de knop **Nu bijwerken** in Beheer).
 *
 * - `?terug=<dagen>`: zoveel dagen terug opnieuw nagaan (standaard 2, hooguit
 *   30), bijvoorbeeld als de cron een tijd heeft stilgelegen.
 * - `?opruimen=1`: nu opruimen, niet pas 's nachts.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function run(req: NextRequest) {
  if (!heeftGeheim(req.headers, process.env.CRON_SECRET, "x-cron-secret")) {
    const admin = await requireAdmin(req);
    if ("error" in admin) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });
  }
  const terugParam = Number(req.nextUrl.searchParams.get("terug"));
  const terug = Number.isInteger(terugParam) && terugParam > 0 ? Math.min(terugParam, BEWAAR_RUW_DAGEN) : STANDAARD_TERUG;
  const opruimen = req.nextUrl.searchParams.get("opruimen") === "1" ? true : undefined;

  // Los van elkaar: loopt het ene vast, dan wordt het andere toch bijgewerkt.
  const [gebruik, model] = await Promise.allSettled([
    werkBij(blobGebruikStore(), { terug, opruimen }),
    werkModelgebruikBij(modelStore(), { terug, opruimen }),
  ]);
  if (gebruik.status === "rejected") console.error("[gebruik/cron] bijwerken mislukt:", gebruik.reason);
  if (model.status === "rejected") console.error("[gebruik/cron] modelgebruik bijwerken mislukt:", model.reason);
  if (gebruik.status === "rejected" || model.status === "rejected") {
    return NextResponse.json({ error: "Bijwerken is mislukt. Zie de logs." }, { status: 500 });
  }

  const verslag = { ...gebruik.value, model: model.value };
  if (verslag.uren.length > 0 || verslag.opgeruimd || model.value.uren.length > 0 || model.value.opgeruimd) {
    console.info("[gebruik/cron]", JSON.stringify(verslag));
  }
  return NextResponse.json(verslag, { headers: { "Cache-Control": "no-store" } });
}

export const GET = run;
export const POST = run;
