import { NextRequest, NextResponse } from "next/server";

import { readJsonBody, requireAdmin } from "@/lib/api-admin";
import { controleerDezeBuild } from "@/lib/beheer/architectuur/pakketten-bron";
import { BUNNY_ZONES, DIENSTEN } from "@/lib/beheer/architectuur/register";
import { voerUit } from "@/lib/beheer/architectuur/run";
import { alleSleutelStatussen, isIngesteld, sleutelStatus } from "@/lib/beheer/architectuur/status";
import { blobArchitectuurStore } from "@/lib/beheer/architectuur/store";
import { readKeuzes } from "@/lib/modellen/store";

/**
 * Beheer > Architectuur: wat er live te zien is naast het register (dat
 * importeert de pagina zelf). Alleen of een sleutel is ingesteld, nooit de
 * waarde. Zie `docs/architectuur.md`.
 *
 * - GET: sleutels, controles, metingen, pakketten en de modelkeuzes.
 * - POST `{ actie: "meten" | "controleren" | "pakketten" | "alles" }`: nu meten of controleren.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const GESCHIEDENIS_DAGEN = 90;

async function toestand() {
  const store = blobArchitectuurStore();
  const env = process.env;
  const [controle, metingen, pakketten, modelKeuzes] = await Promise.all([
    store.leesControle().catch(() => ({})),
    store.leesMetingen(GESCHIEDENIS_DAGEN).catch(() => []),
    store.leesPakketten().catch(() => null),
    readKeuzes(),
  ]);
  return {
    omgeving: env.VERCEL_ENV ?? "lokaal",
    sleutels: alleSleutelStatussen(env),
    ingesteld: Object.fromEntries(DIENSTEN.map((d) => [d.id, isIngesteld(d, env)])),
    zones: Object.fromEntries(
      BUNNY_ZONES.map((z) => [z.id, sleutelStatus(z.zoneSleutel, env).ingesteld && sleutelStatus(z.keySleutel, env).ingesteld])
    ),
    controle,
    metingen,
    pakketten,
    modelKeuzes,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  try {
    return NextResponse.json(await toestand(), { headers: NO_STORE });
  } catch (err) {
    console.error("[beheer/architectuur] laden mislukt:", err);
    return NextResponse.json({ error: "Het overzicht kon niet worden geladen. Probeer het opnieuw." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  const body = await readJsonBody(req);
  const actie = body?.actie;
  if (actie !== "meten" && actie !== "controleren" && actie !== "pakketten" && actie !== "alles") {
    return NextResponse.json({ error: "Kies meten, controleren, pakketten of alles." }, { status: 400 });
  }
  const alles = actie === "alles";
  const uit = await voerUit(
    blobArchitectuurStore(),
    process.env,
    { meten: alles || actie === "meten", controleren: alles || actie === "controleren", pakketten: alles || actie === "pakketten" },
    { pakketten: controleerDezeBuild }
  );
  if (uit.fouten.length) console.error("[beheer/architectuur]", uit.fouten.join(" | "));
  return NextResponse.json({ ...(await toestand()), fouten: uit.fouten }, { headers: NO_STORE });
}
