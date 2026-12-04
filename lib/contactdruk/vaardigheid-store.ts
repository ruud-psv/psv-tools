import { del, get, put } from "@vercel/blob";

import { STANDAARD, type ContactdrukVaardigheid } from "./vaardigheid";

/**
 * De vaardigheid Contactdruk-advies staat als één JSON-bestand in Vercel Blob,
 * net als de vaardigheden van de assistent. Zonder bestand (of zonder Blob,
 * lokaal en in tests) geldt de standaard uit `vaardigheid.ts`.
 */
const PATH = "beheer/contactdruk-vaardigheid.json";
const CACHE_MS = 15_000;

let cache: { vaardigheid: ContactdrukVaardigheid; at: number } | null = null;

async function load(): Promise<ContactdrukVaardigheid> {
  const result = await get(PATH, { access: "private", useCache: false });
  if (!result?.stream) return STANDAARD;
  const data = JSON.parse(await new Response(result.stream).text()) as Partial<ContactdrukVaardigheid>;
  return {
    werkwijze: typeof data.werkwijze === "string" && data.werkwijze.trim() ? data.werkwijze : STANDAARD.werkwijze,
    doelgroepen: Array.isArray(data.doelgroepen) && data.doelgroepen.length ? data.doelgroepen : STANDAARD.doelgroepen,
    nietMeetellen: Array.isArray(data.nietMeetellen) ? data.nietMeetellen : STANDAARD.nietMeetellen,
    agendas: Array.isArray(data.agendas) ? data.agendas : STANDAARD.agendas,
    ...(data.bijgewerktOp && { bijgewerktOp: data.bijgewerktOp }),
    ...(data.bijgewerktDoor && { bijgewerktDoor: data.bijgewerktDoor }),
  };
}

/** Voor de pagina en het advies: bij een storing de laatst bekende, of de standaard. */
export async function readContactdrukVaardigheid(): Promise<ContactdrukVaardigheid> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.vaardigheid;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return STANDAARD;
  try {
    const vaardigheid = await load();
    cache = { vaardigheid, at: Date.now() };
    return vaardigheid;
  } catch (err) {
    console.error("[contactdruk] vaardigheid lezen mislukt:", err instanceof Error ? err.message : err);
    return cache?.vaardigheid ?? STANDAARD;
  }
}

/** Voor het beheer: altijd vers, en een storing gooit een fout. */
export async function readContactdrukVaardigheidStrict(): Promise<ContactdrukVaardigheid> {
  const vaardigheid = await load();
  cache = { vaardigheid, at: Date.now() };
  return vaardigheid;
}

export async function writeContactdrukVaardigheid(vaardigheid: ContactdrukVaardigheid): Promise<void> {
  await put(PATH, JSON.stringify(vaardigheid, null, 2), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  cache = { vaardigheid, at: Date.now() };
}

/** Terug naar de standaard: het bestand weg. */
export async function resetContactdrukVaardigheid(): Promise<void> {
  await del(PATH);
  cache = { vaardigheid: STANDAARD, at: Date.now() };
}
