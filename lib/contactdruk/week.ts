import { NextResponse } from "next/server";

import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { kalenderTaken, maandagVan, plusDagen, productiebordConfig, type KalenderTaak } from "@/lib/asana/kalender";

/** Taken van de week waarin `dag` valt; gedeeld met het advies. */
export async function takenVanWeek(dag: string): Promise<{ maandag: string; zondag: string; taken: KalenderTaak[] }> {
  const maandag = maandagVan(dag);
  const zondag = plusDagen(maandag, 6);
  const taken = await kalenderTaken({ token: asanaConfig().token, project: productiebordConfig(), van: maandag, tot: zondag });
  return { maandag, zondag, taken };
}

export function asanaFoutAntwoord(err: unknown, bron: string, headers: Record<string, string>): NextResponse {
  if (err instanceof AsanaConfigError) return NextResponse.json({ error: err.message }, { status: 500, headers });
  if (err instanceof AsanaFout) {
    console.error(`[${bron}] Asana ${err.status}: ${err.message}`);
    return NextResponse.json({ error: `Asana gaf een fout (${err.status}): ${err.message}` }, { status: 502, headers });
  }
  console.error(`[${bron}] Asana niet bereikbaar:`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: "Asana is niet bereikbaar." }, { status: 502, headers });
}
