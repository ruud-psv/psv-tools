import { del, get, put } from "@vercel/blob";

import { STANDAARD, type ContactdrukInstellingen } from "./instellingen";

/**
 * De instellingen van Contactdruk staan als één JSON-bestand in Vercel Blob.
 * Zonder bestand (of zonder Blob, lokaal en in tests) geldt de standaard uit
 * `instellingen.ts`.
 *
 * De naam van het bestand is van toen dit nog "de vaardigheid" heette en ook
 * de werkwijze bevatte. Die werkwijze staat nu in de vaardigheden; een oude
 * eigen versie wordt daar één keer overgenomen (`lib/assistent/standaard.ts`).
 */
const PATH = "beheer/contactdruk-vaardigheid.json";
const CACHE_MS = 15_000;

let cache: { instellingen: ContactdrukInstellingen; at: number } | null = null;

async function load(): Promise<ContactdrukInstellingen> {
  const result = await get(PATH, { access: "private", useCache: false });
  if (!result?.stream) return STANDAARD;
  const data = JSON.parse(await new Response(result.stream).text()) as Partial<ContactdrukInstellingen>;
  return {
    doelgroepen: Array.isArray(data.doelgroepen) && data.doelgroepen.length ? data.doelgroepen : STANDAARD.doelgroepen,
    nietMeetellen: Array.isArray(data.nietMeetellen) ? data.nietMeetellen : STANDAARD.nietMeetellen,
    agendas: Array.isArray(data.agendas) ? data.agendas : STANDAARD.agendas,
    ...(data.bijgewerktOp && { bijgewerktOp: data.bijgewerktOp }),
    ...(data.bijgewerktDoor && { bijgewerktDoor: data.bijgewerktDoor }),
  };
}

/** Voor de pagina en het advies: bij een storing de laatst bekende, of de standaard. */
export async function readContactdrukInstellingen(): Promise<ContactdrukInstellingen> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.instellingen;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return STANDAARD;
  try {
    const instellingen = await load();
    cache = { instellingen, at: Date.now() };
    return instellingen;
  } catch (err) {
    console.error("[contactdruk] instellingen lezen mislukt:", err instanceof Error ? err.message : err);
    return cache?.instellingen ?? STANDAARD;
  }
}

/** Voor het beheer: altijd vers, en een storing gooit een fout. */
export async function readContactdrukInstellingenStrict(): Promise<ContactdrukInstellingen> {
  const instellingen = await load();
  cache = { instellingen, at: Date.now() };
  return instellingen;
}

/**
 * De werkwijze uit de tijd dat die hier stond, als iemand hem had aangepast.
 * Alleen nog om hem één keer over te nemen in de vaardigheden.
 */
export async function leesOudeWerkwijze(): Promise<string | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  const result = await get(PATH, { access: "private", useCache: false });
  if (!result?.stream) return null;
  const data = JSON.parse(await new Response(result.stream).text()) as { werkwijze?: unknown };
  return typeof data.werkwijze === "string" && data.werkwijze.trim() ? data.werkwijze : null;
}

export async function writeContactdrukInstellingen(instellingen: ContactdrukInstellingen): Promise<void> {
  // Een oude werkwijze blijft staan tot hij in de vaardigheden is overgenomen.
  const werkwijze = await leesOudeWerkwijze();
  await put(PATH, JSON.stringify({ ...instellingen, ...(werkwijze && { werkwijze }) }, null, 2), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  cache = { instellingen, at: Date.now() };
}

/** Terug naar de standaard. Een oude werkwijze blijft staan tot hij is overgenomen. */
export async function resetContactdrukInstellingen(): Promise<void> {
  const werkwijze = await leesOudeWerkwijze();
  if (werkwijze) {
    await put(PATH, JSON.stringify({ werkwijze }, null, 2), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  } else {
    await del(PATH);
  }
  cache = { instellingen: STANDAARD, at: Date.now() };
}
