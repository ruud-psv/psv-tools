import { randomBytes } from "node:crypto";
import { get, list, put } from "@vercel/blob";

import type { Analyse } from "./analyse";
import { tijdSleutel, type LogRegel } from "./logboek";

/**
 * Opslag van `/yves/paid-ads` in Vercel Blob (privé):
 * - `yves-paid-ads/analyse.json`: de laatste analyse, met per aanbeveling het
 *   besluit (doorgevoerd, zelf gedaan, afgewezen).
 * - `yves-paid-ads/logboek/<tijd>-<id>.json`: één bestand per wijziging, zodat
 *   twee wijzigingen tegelijk elkaar niet overschrijven.
 */

const PREFIX = "yves-paid-ads/";
const ANALYSE = `${PREFIX}analyse.json`;
const LOGBOEK = `${PREFIX}logboek/`;
const MAX_LOGBOEK = 200;

export function nieuwId(): string {
  return randomBytes(8).toString("hex");
}

async function leesJson<T>(pathname: string): Promise<T | null> {
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result?.stream) return null;
  return JSON.parse(await new Response(result.stream).text()) as T;
}

async function schrijfJson(pathname: string, data: unknown): Promise<void> {
  await put(pathname, JSON.stringify(data), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function leesLaatsteAnalyse(): Promise<Analyse | null> {
  return leesJson<Analyse>(ANALYSE);
}

export async function bewaarAnalyse(analyse: Analyse): Promise<void> {
  await schrijfJson(ANALYSE, analyse);
}

export async function schrijfLogboek(regels: LogRegel[]): Promise<void> {
  await Promise.all(regels.map((r) => schrijfJson(`${LOGBOEK}${tijdSleutel(r.tijd)}-${r.id}.json`, r)));
}

/** De laatste wijzigingen, nieuwste eerst. */
export async function leesLogboek(max = MAX_LOGBOEK): Promise<LogRegel[]> {
  const paden: string[] = [];
  let cursor: string | undefined;
  do {
    const res = await list({ prefix: LOGBOEK, cursor, limit: 1000 });
    paden.push(...res.blobs.map((b) => b.pathname));
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  const nieuwste = paden.sort().reverse().slice(0, max);
  const regels = await Promise.all(nieuwste.map((p) => leesJson<LogRegel>(p).catch(() => null)));
  return regels.filter((r): r is LogRegel => r !== null);
}
