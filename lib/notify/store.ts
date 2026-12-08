import { createHash } from "node:crypto";

import type { Destination, LogEntry, Route } from "./types";
import { MAX_ATTEMPTS } from "./types";

/**
 * Opslag van de notificatielaag. PSV Tools heeft geen database; dit staat als
 * privé JSON in Vercel Blob (`blobNotifyStore`), in de tests in het geheugen.
 *
 * - `notify/config.json`: bestemmingen en routes (Beheer > Meldingen).
 * - `notify/log/<sleutel>.json`: één bestand per melding per bestemming, zodat
 *   de cron en `/api/notify` tegelijk kunnen schrijven.
 * - `notify/retry/<sleutel>.json`: leeg merkteken zolang een melding mislukt
 *   is en nog een poging krijgt; zo hoeft een run niet het hele log te lezen.
 * - `notify/sources/<id>.json`: wat een bron zelf onthoudt, en of zijn eerste
 *   run (alleen vastleggen, niets versturen) al geweest is.
 */

export interface NotifyConfig {
  destinations: Destination[];
  routes: Route[];
}

export interface NotifyStore {
  getConfig(): Promise<NotifyConfig>;
  saveConfig(config: NotifyConfig): Promise<void>;
  getLog(dedupeKey: string, destination: string): Promise<LogEntry | null>;
  putLog(entry: LogEntry): Promise<void>;
  /** Mislukte meldingen die nog een poging krijgen. */
  listRetries(): Promise<LogEntry[]>;
  recentLog(limit: number): Promise<LogEntry[]>;
  getSourceState<T>(id: string): Promise<T | null>;
  saveSourceState(id: string, state: unknown): Promise<void>;
}

export function logKey(dedupeKey: string, destination: string): string {
  return createHash("sha256").update(`${dedupeKey}|${destination}`).digest("hex").slice(0, 40);
}

export function needsRetry(entry: LogEntry): boolean {
  return entry.status === "failed" && entry.attempts < MAX_ATTEMPTS;
}

const LEEG: NotifyConfig = { destinations: [], routes: [] };

/* ---------- Geheugen (tests) ---------- */

export function memoryNotifyStore(start: Partial<NotifyConfig> = {}): NotifyStore & { log: Map<string, LogEntry> } {
  let config: NotifyConfig = { ...LEEG, ...start };
  const log = new Map<string, LogEntry>();
  const bronnen = new Map<string, unknown>();
  return {
    log,
    async getConfig() {
      return structuredClone(config);
    },
    async saveConfig(c) {
      config = structuredClone(c);
    },
    async getLog(k, d) {
      const e = log.get(logKey(k, d));
      return e ? structuredClone(e) : null;
    },
    async putLog(e) {
      log.set(logKey(e.dedupeKey, e.destination), structuredClone(e));
    },
    async listRetries() {
      return [...log.values()].filter(needsRetry).map((e) => structuredClone(e));
    },
    async recentLog(limit) {
      return [...log.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
    },
    async getSourceState<T>(id: string) {
      return (bronnen.has(id) ? structuredClone(bronnen.get(id)) : null) as T | null;
    },
    async saveSourceState(id, state) {
      bronnen.set(id, structuredClone(state));
    },
  };
}

/* ---------- Vercel Blob ---------- */

const CONFIG = "notify/config.json";
const LOG = "notify/log/";
const RETRY = "notify/retry/";
const SOURCES = "notify/sources/";

export function blobNotifyStore(): NotifyStore {
  // Pas laden als het nodig is, zodat de tests (met de geheugenversie) geen Blob nodig hebben.
  const blob = () => import("@vercel/blob");
  const lees = async <T>(pad: string): Promise<T | null> => {
    const { readPrivateBlob } = await import("../blob/read");
    const bytes = await readPrivateBlob(pad);
    return bytes ? (JSON.parse(bytes.toString("utf8")) as T) : null;
  };
  const schrijf = async (pad: string, data: unknown) => {
    const { put } = await blob();
    await put(pad, JSON.stringify(data), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
  };
  const alle = async (prefix: string) => {
    const { list } = await blob();
    const uit: { pathname: string; uploadedAt: Date }[] = [];
    let cursor: string | undefined;
    do {
      const pagina = await list({ prefix, cursor, limit: 1000 });
      uit.push(...pagina.blobs);
      cursor = pagina.hasMore ? pagina.cursor : undefined;
    } while (cursor);
    return uit;
  };
  const leesVeel = async (paden: string[]) => {
    const uit: LogEntry[] = [];
    for (let i = 0; i < paden.length; i += 10) {
      const deel = await Promise.all(paden.slice(i, i + 10).map((p) => lees<LogEntry>(p).catch(() => null)));
      uit.push(...deel.filter((e): e is LogEntry => e !== null));
    }
    return uit;
  };

  return {
    async getConfig() {
      const c = await lees<NotifyConfig>(CONFIG);
      return { destinations: c?.destinations ?? [], routes: c?.routes ?? [] };
    },
    saveConfig: (c) => schrijf(CONFIG, c),
    getLog: (k, d) => lees<LogEntry>(`${LOG}${logKey(k, d)}.json`),
    async putLog(e) {
      const sleutel = logKey(e.dedupeKey, e.destination);
      await schrijf(`${LOG}${sleutel}.json`, e);
      if (needsRetry(e)) {
        await schrijf(`${RETRY}${sleutel}.json`, {});
      } else {
        const { del } = await blob();
        await del(`${RETRY}${sleutel}.json`).catch(() => undefined);
      }
    },
    async listRetries() {
      const merktekens = await alle(RETRY);
      const entries = await leesVeel(merktekens.map((b) => `${LOG}${b.pathname.slice(RETRY.length)}`));
      return entries.filter(needsRetry);
    },
    async recentLog(limit) {
      const blobs = (await alle(LOG)).sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt)).slice(0, limit);
      const entries = await leesVeel(blobs.map((b) => b.pathname));
      return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    getSourceState: <T>(id: string) => lees<T>(`${SOURCES}${id}.json`),
    saveSourceState: (id, state) => schrijf(`${SOURCES}${id}.json`, state),
  };
}
