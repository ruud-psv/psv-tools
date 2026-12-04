import { NextResponse } from "next/server";

import { AsanaConfigError, AsanaFout, asanaConfig } from "@/lib/asana/client";
import { kalenderTaken, maandagVan, plusDagen, productiebordConfig, type KalenderTaak } from "@/lib/asana/kalender";
import { readKnownProducts } from "@/lib/ringside/store";
import { teltMee } from "./vaardigheid";
import { wedstrijdenUit, type Wedstrijd } from "./wedstrijden";

/**
 * De taken van een week uit het productiebord, zonder wat volgens de
 * vaardigheid niet meetelt (zoals Paid Social). Gedeeld door de pagina en
 * het advies.
 */
export async function takenVanWeek(
  dag: string,
  nietMeetellen: readonly string[]
): Promise<{ maandag: string; zondag: string; taken: KalenderTaak[] }> {
  const maandag = maandagVan(dag);
  const zondag = plusDagen(maandag, 6);
  const alle = await kalenderTaken({ token: asanaConfig().token, project: productiebordConfig(), van: maandag, tot: zondag });
  return { maandag, zondag, taken: alle.filter((t) => teltMee(t.naam, nietMeetellen)) };
}

/**
 * De productenlijst van Ringside is groot (hij zit in het verkoopbestand);
 * een uur per serverinstantie bewaren is ruim genoeg voor een speelschema.
 */
const PRODUCTEN_MS = 60 * 60 * 1000;
let producten: { lijst: { name: string; eventDate: string }[]; at: number } | null = null;

/** De wedstrijden van PSV 1, Jong PSV en PSV Vrouwen in de week. Gooit nooit: zonder data een lege lijst. */
export async function wedstrijdenVanWeek(maandag: string): Promise<Wedstrijd[]> {
  try {
    if (!producten || Date.now() - producten.at > PRODUCTEN_MS) {
      const lijst = process.env.BLOB_READ_WRITE_TOKEN ? await readKnownProducts() : [];
      if (lijst.length || !producten) producten = { lijst, at: Date.now() };
    }
    return wedstrijdenUit(producten.lijst, maandag, plusDagen(maandag, 6));
  } catch (err) {
    console.error("[contactdruk] wedstrijden lezen mislukt:", err instanceof Error ? err.message : err);
    return [];
  }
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
