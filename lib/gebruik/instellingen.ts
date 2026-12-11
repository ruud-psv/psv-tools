import type { GebruikStore } from "./store";
import type { GebruikInstellingen } from "./types";

/**
 * Beheer > Gebruik: staat meten aan, en tellen admins mee? Standaard staat
 * meten **uit**: het gaat pas aan als een admin het aanzet, na de
 * privacy-check. Elke serverinstantie houdt de instellingen 15 seconden vast,
 * net als de toegangslijst; een wijziging is dus binnen een halve minuut overal
 * actief.
 */

const PAD = "instellingen.json";
const CACHE_MS = 15_000;

export const STANDAARD_INSTELLINGEN: GebruikInstellingen = { aan: false, adminsMeetellen: false };

let cache: { instellingen: GebruikInstellingen; at: number } | null = null;

export function schoonInstellingen(invoer: unknown): GebruikInstellingen {
  const i = invoer && typeof invoer === "object" ? (invoer as Record<string, unknown>) : {};
  return {
    aan: i.aan === true,
    adminsMeetellen: i.adminsMeetellen === true,
    ...(typeof i.gewijzigdOp === "string" ? { gewijzigdOp: i.gewijzigdOp } : {}),
    ...(typeof i.gewijzigdDoor === "string" ? { gewijzigdDoor: i.gewijzigdDoor } : {}),
  };
}

export async function leesInstellingen(store: GebruikStore, { vers = false } = {}): Promise<GebruikInstellingen> {
  if (!vers && cache && Date.now() - cache.at < CACHE_MS) return cache.instellingen;
  try {
    const instellingen = schoonInstellingen(await store.lees(PAD));
    cache = { instellingen, at: Date.now() };
    return instellingen;
  } catch (err) {
    // Opslag even onbereikbaar: de laatst bekende stand, en zonder die niet meten.
    console.error("[gebruik] Instellingen lezen mislukt:", err);
    return cache?.instellingen ?? STANDAARD_INSTELLINGEN;
  }
}

export async function schrijfInstellingen(store: GebruikStore, instellingen: GebruikInstellingen): Promise<void> {
  await store.schrijf(PAD, instellingen);
  cache = { instellingen, at: Date.now() };
}

/** Alleen voor tests. */
export function wisInstellingenCache(): void {
  cache = null;
}
