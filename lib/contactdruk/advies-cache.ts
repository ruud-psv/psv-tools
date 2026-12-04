import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";

import type { Advies, AdviesInvoer } from "./advies";

/**
 * Een advies wordt bewaard in Vercel Blob, per week en per versie van de
 * invoer: dezelfde taken (naam, dag, briefing), dezelfde wedstrijden, dezelfde
 * werkwijze, dezelfde doelgroepen en hetzelfde model geven hetzelfde bestand.
 * Verandert er iets in Asana, de vaardigheid of de instellingen, dan komt er
 * vanzelf een nieuw advies. Zo kan de
 * pagina het advies meteen tonen zonder bij elk bezoek Claude aan te roepen.
 */

export function adviesSleutel(invoer: Omit<AdviesInvoer, "vandaag">, model: string): string {
  const inhoud = JSON.stringify({
    model,
    werkwijze: invoer.werkwijze,
    doelgroepen: invoer.doelgroepen,
    wedstrijden: invoer.wedstrijden,
    taken: invoer.taken.map((t) => [t.gid, t.dag, t.tijd ?? "", t.naam, t.notes, t.velden]),
  });
  const hash = createHash("sha256").update(inhoud).digest("hex").slice(0, 24);
  return `contactdruk/advies/${invoer.maandag}/${hash}.json`;
}

export interface BewaardAdvies {
  advies: Advies;
  gemaaktOp: string;
  model: string;
}

export async function leesBewaardAdvies(sleutel: string): Promise<BewaardAdvies | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const result = await get(sleutel, { access: "private", useCache: false });
    if (!result?.stream) return null;
    return JSON.parse(await new Response(result.stream).text()) as BewaardAdvies;
  } catch {
    return null;
  }
}

export async function bewaarAdvies(sleutel: string, bewaard: BewaardAdvies): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await put(sleutel, JSON.stringify(bewaard), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
  } catch (err) {
    console.error("[contactdruk] advies bewaren mislukt:", err instanceof Error ? err.message : err);
  }
}
