import { NextRequest, NextResponse } from "next/server";

import { requireAdmin } from "@/lib/api-admin";
import { heeftGeheim } from "@/lib/notify/auth";
import { runSources } from "@/lib/notify/dispatch";
import { registeredSources } from "@/lib/notify/sources";
import { blobNotifyStore } from "@/lib/notify/store";
import { standaardTransports } from "@/lib/notify/transports";
import { publiekeBasis } from "@/lib/public-url";

/**
 * De notificatielaag, één run: alle bronnen nagaan, routeren, versturen,
 * loggen, en mislukte meldingen van eerder opnieuw proberen. Zie
 * `docs/meldingen.md`.
 *
 * Toegang: `Authorization: Bearer <CRON_SECRET>` (of `x-cron-secret`), van
 * welke scheduler ook (nu Vercel Cron, elke 10 minuten; straks Azure), of een
 * admin met een sessie (Beheer > Meldingen).
 *
 * `?dryRun=1`: niets versturen of bewaren; geeft de kaarten terug.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function run(req: NextRequest) {
  if (!heeftGeheim(req.headers, process.env.CRON_SECRET, "x-cron-secret")) {
    const admin = await requireAdmin(req);
    if ("error" in admin) return NextResponse.json({ error: "Geen toegang." }, { status: 401 });
  }
  const dryRun = req.nextUrl.searchParams.get("dryRun") === "1";

  const store = blobNotifyStore();
  const sources = registeredSources({ store, basisUrl: publiekeBasis(req.nextUrl.origin) });
  const start = Date.now();
  try {
    const uitkomst = await runSources({ store, transportFor: standaardTransports() }, sources, { dryRun });
    const alle = [...uitkomst.sources.flatMap((s) => s.results), ...uitkomst.retries];
    const telling = Object.fromEntries(
      ["sent", "failed", "skipped", "seeded", "dry-run"].map((o) => [o, alle.filter((r) => r.outcome === o).length])
    );
    console.info(`[notify/cron] ${dryRun ? "dry-run " : ""}klaar in ${Date.now() - start} ms:`, JSON.stringify(telling));
    return NextResponse.json({ dryRun, ranAt: new Date().toISOString(), counts: telling, ...uitkomst }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[notify/cron] run mislukt:", err);
    return NextResponse.json({ error: "De run is mislukt. Zie de logs." }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
