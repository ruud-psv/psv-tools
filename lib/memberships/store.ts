/**
 * Opslag van de memberships in Vercel Blob, onder `ringside/memberships/`.
 *
 * - **`data.json.gz`**: de geldige periodes en de cursors, in één bestand zodat
 *   ze nooit uit elkaar lopen. Groot (honderdduizenden periodes); alleen de cron
 *   leest het.
 * - **`summary.json`**: de cijfers voor de pagina (`analysis.ts`), klein. Wordt
 *   alleen geschreven na een complete doorloop, zodat de pagina tijdens een
 *   nieuwe doorloop de vorige cijfers houdt.
 * - **`state.json`**: het slot en de laatste fout.
 *
 * Een databestand dat er wel is maar niet te lezen, is een fout en geen lege
 * lijst: anders begint een run leeg en schrijft dat terug over de data.
 */

import { gunzipSync, gzipSync } from "node:zlib";
import { put } from "@vercel/blob";
import { readPrivateBlob } from "../blob/read";
import type { MembershipSummary } from "./analysis";
import { emptyMembershipData, type MembershipData } from "./data";
import type { MembershipProgress } from "./status";

const PREFIX = "ringside/memberships";
const DATA_PATH = `${PREFIX}/data.json.gz`;
const SUMMARY_PATH = `${PREFIX}/summary.json`;
const STATE_PATH = `${PREFIX}/state.json`;

export interface MembershipState {
  runs: number;
  lastRunAt: string | null;
  lastError: string | null;
  /** Tot wanneer een run bezig is; een verlopen slot telt niet. */
  runningUntil: string | null;
  /** De voortgang na de laatste run; `null` voor de eerste. */
  progress: MembershipProgress | null;
}

export const EMPTY_MEMBERSHIP_STATE: MembershipState = {
  runs: 0,
  lastRunAt: null,
  lastError: null,
  runningUntil: null,
  progress: null,
};

export function isMembershipLocked(state: MembershipState, now = Date.now()): boolean {
  if (!state.runningUntil) return false;
  const until = new Date(state.runningUntil).getTime();
  return Number.isFinite(until) && until > now;
}

export async function readMembershipState(): Promise<MembershipState> {
  const bytes = await readPrivateBlob(STATE_PATH);
  if (!bytes) return { ...EMPTY_MEMBERSHIP_STATE };
  try {
    return { ...EMPTY_MEMBERSHIP_STATE, ...(JSON.parse(bytes.toString("utf8")) as Partial<MembershipState>) };
  } catch {
    console.error(`[memberships] ${STATE_PATH} niet te lezen.`);
    return { ...EMPTY_MEMBERSHIP_STATE };
  }
}

export async function writeMembershipState(state: MembershipState): Promise<void> {
  await put(STATE_PATH, JSON.stringify(state), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

/** De data, of `null` als er nog niets is ingelezen. Gooit als het bestand onleesbaar is. */
export async function readMembershipData(): Promise<MembershipData | null> {
  const bytes = await readPrivateBlob(DATA_PATH);
  if (!bytes) return null;
  const parsed = JSON.parse(gunzipSync(bytes).toString("utf8")) as Partial<MembershipData> | null;
  if (!parsed || typeof parsed !== "object" || typeof parsed.rows !== "object" || !Array.isArray(parsed.productIds)) {
    throw new Error(`${DATA_PATH} heeft niet de verwachte vorm.`);
  }
  const empty = emptyMembershipData();
  return { ...empty, ...parsed, checks: { ...empty.checks, ...parsed.checks } } as MembershipData;
}

export async function writeMembershipData(data: MembershipData): Promise<void> {
  await put(DATA_PATH, gzipSync(JSON.stringify(data)), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/gzip",
  });
}

/** De cijfers voor de pagina, of `null` als er nog geen complete doorloop is geweest. */
export async function readMembershipSummary(): Promise<MembershipSummary | null> {
  const bytes = await readPrivateBlob(SUMMARY_PATH);
  if (!bytes) return null;
  try {
    return JSON.parse(bytes.toString("utf8")) as MembershipSummary;
  } catch (error) {
    console.error(`[memberships] ${SUMMARY_PATH} niet te lezen:`, error instanceof Error ? error.message : error);
    return null;
  }
}

export async function writeMembershipSummary(summary: MembershipSummary): Promise<void> {
  await put(SUMMARY_PATH, JSON.stringify(summary), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}
