import { NextRequest, NextResponse } from "next/server";

import { requireAdmin } from "@/lib/api-admin";
import { controleerDezeBuild } from "@/lib/beheer/architectuur/pakketten-bron";
import { voerUit } from "@/lib/beheer/architectuur/run";
import { blobArchitectuurStore } from "@/lib/beheer/architectuur/store";
import { heeftGeheim } from "@/lib/notify/auth";

/**
 * Elke nacht: de omvang van Vercel Blob per map meten, elke koppeling
 * controleren en de npm-pakketten op bekende lekken nakijken, voor Beheer >
 * Architectuur. Een storing of een ernstig lek komt via de meldingenlaag in
 * Teams (bron `architectuur`). Zie `docs/architectuur.md`.
 *
 * Toegang: `Authorization: Bearer <CRON_SECRET>` (of `x-cron-secret`), of een admin.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(req: NextRequest) {
  if (!heeftGeheim(req.headers, process.env.CRON_SECRET, "x-cron-secret")) {
    const admin = await requireAdmin(req);
    if ("error" in admin) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });
  }
  const uit = await voerUit(blobArchitectuurStore(), process.env, { meten: true, controleren: true, pakketten: true }, { pakketten: controleerDezeBuild });
  const storingen = Object.entries(uit.controle ?? {})
    .filter(([, u]) => u.status === "fout")
    .map(([id]) => id);
  console.info("[architectuur/cron]", JSON.stringify({ storingen, fouten: uit.fouten, bestanden: uit.meting?.totaal.aantal, lekken: uit.pakketten?.lekken.length }));
  return NextResponse.json(
    { storingen, fouten: uit.fouten, totaal: uit.meting?.totaal ?? null },
    { status: uit.fouten.length ? 500 : 200, headers: { "Cache-Control": "no-store" } }
  );
}

export const GET = run;
export const POST = run;
