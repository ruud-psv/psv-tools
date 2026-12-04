import { get, put } from "@vercel/blob";

import { leesOudeWerkwijze } from "@/lib/contactdruk/instellingen-store";
import { STANDAARD_IDS, metStandaard, standaardVaardigheden } from "./standaard";
import { normaliseer, type Vaardigheid } from "./vaardigheden";

/**
 * De vaardigheden staan als één JSON-bestand in Vercel Blob, net als de
 * MCP-servers en de Model garden. De assistent leest ze bij elke vraag;
 * daarom een korte cache per serverinstantie.
 *
 * `neergezet` onthoudt welke standaardvaardigheden (`standaard.ts`) al in de
 * lijst hebben gestaan. Zolang een standaard daar niet in staat, wordt hij bij
 * het lezen toegevoegd; bij de eerstvolgende wijziging komt hij echt in het
 * bestand.
 */
const PATH = "beheer/assistent-vaardigheden.json";
const CACHE_MS = 15_000;

let cache: { vaardigheden: Vaardigheid[]; at: number } | null = null;

async function load(): Promise<Vaardigheid[]> {
  const result = await get(PATH, { access: "private", useCache: false });
  const data = result?.stream
    ? (JSON.parse(await new Response(result.stream).text()) as { vaardigheden?: Vaardigheid[]; neergezet?: string[] })
    : {};
  const lijst = (Array.isArray(data.vaardigheden) ? data.vaardigheden : []).map(normaliseer);
  const neergezet = Array.isArray(data.neergezet) ? data.neergezet : [];
  if (STANDAARD_IDS.every((id) => neergezet.includes(id))) return lijst;
  // Een eigen werkwijze uit het oude tabblad Vaardigheden gaat voor op de standaard.
  const oud = await leesOudeWerkwijze().catch(() => null);
  return metStandaard(lijst, neergezet, standaardVaardigheden(oud));
}

/** Voor de assistent: bij een storing de laatst bekende lijst, of geen. */
export async function readVaardigheden(): Promise<Vaardigheid[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.vaardigheden;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return metStandaard([], [], standaardVaardigheden());
  try {
    const vaardigheden = await load();
    cache = { vaardigheden, at: Date.now() };
    return vaardigheden;
  } catch (err) {
    console.error("[assistent] vaardigheden lezen mislukt:", err instanceof Error ? err.message : err);
    return cache?.vaardigheden ?? metStandaard([], [], standaardVaardigheden());
  }
}

/** Voor het beheer: altijd vers, en een storing gooit een fout, zodat er niets wordt overschreven. */
export async function readVaardighedenStrict(): Promise<Vaardigheid[]> {
  const vaardigheden = await load();
  cache = { vaardigheden, at: Date.now() };
  return vaardigheden;
}

export async function writeVaardigheden(vaardigheden: Vaardigheid[]): Promise<void> {
  const sorted = [...vaardigheden].sort((a, b) => a.naam.localeCompare(b.naam, "nl"));
  // Alles wat nu in de lijst staat (of eruit is gehaald) is neergezet.
  await put(PATH, JSON.stringify({ vaardigheden: sorted, neergezet: STANDAARD_IDS }, null, 2), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  cache = { vaardigheden: sorted, at: Date.now() };
}
