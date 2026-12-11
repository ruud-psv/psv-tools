import { randomBytes } from "node:crypto";

import { valideerEvent } from "./events";
import { leesInstellingen } from "./instellingen";
import { isGemetenPagina, normaliseerPad, toolVoorPad } from "./pad";
import { gebruikSleutel, pseudoniem } from "./pseudoniem";
import type { GebruikStore } from "./store";
import { dagEnUur } from "./tijd";
import type { Bron, GebruikEvent } from "./types";

/**
 * Events vastleggen: controleren tegen het meetplan, de collega vervangen door
 * een pseudoniem, en als één bestand in de opslag zetten. Gedeeld door de
 * browser (`/api/gebruik`), de API-routes (`trackServer`) en de middleware.
 *
 * Er wordt niets bewaard als meten uit staat, of als het een admin is en
 * admins niet meetellen.
 */

/** Zoveel events per keer; de browser stuurt er minder. */
export const MAX_PER_BATCH = 50;

/** Wat binnenkomt, nog niet gecontroleerd. */
export interface Melding {
  naam: unknown;
  pad: unknown;
  /** Alleen vanaf de server: de tool, als die niet uit het pad volgt. */
  tool?: string;
  eig?: unknown;
}

export interface Afzender {
  /** E-mailadres uit de sessie; `null` voor externe bezoekers van een deellink. */
  email: string | null;
  bron: Bron;
}

export interface Omgeving {
  store: GebruikStore;
  nu?: Date;
  /** Voor tests; standaard de toegangslijst van Beheer > Gebruikers. */
  isAdmin?: (email: string) => Promise<boolean>;
  /** Voor tests; standaard `gebruikSleutel()`. */
  sleutel?: string | null;
}

async function standaardIsAdmin(email: string): Promise<boolean> {
  const { getAccess } = await import("@/lib/access-store");
  return (await getAccess(email)).isAdmin;
}

/** Maakt van meldingen geldige events; laat weg wat niet klopt. */
export function maakEvents(meldingen: Melding[], afzender: Afzender, gebruiker: string | null, nu: Date): GebruikEvent[] {
  const uit: GebruikEvent[] = [];
  for (const m of meldingen.slice(0, MAX_PER_BATCH)) {
    const geldig = valideerEvent(m.naam, m.eig);
    if (!geldig) continue;
    const pad = typeof m.pad === "string" ? normaliseerPad(m.pad) : null;
    if (!pad) continue;
    if (afzender.bron === "browser" && !isGemetenPagina(pad)) continue;
    const tool = m.tool ? normaliseerPad(m.tool) : toolVoorPad(pad);
    if (!tool) continue;
    uit.push({
      naam: geldig.naam,
      tool,
      pad,
      ts: nu.toISOString(),
      gebruiker,
      ...(geldig.eig ? { eig: geldig.eig } : {}),
      bron: afzender.bron,
    });
  }
  return uit;
}

/** Legt meldingen vast en geeft terug hoeveel events er zijn bewaard. */
export async function registreer(omgeving: Omgeving, afzender: Afzender, meldingen: Melding[]): Promise<number> {
  const instellingen = await leesInstellingen(omgeving.store);
  if (!instellingen.aan) return 0;
  if (afzender.email && !instellingen.adminsMeetellen) {
    const isAdmin = await (omgeving.isAdmin ?? standaardIsAdmin)(afzender.email);
    if (isAdmin) return 0;
  }

  const sleutel = omgeving.sleutel !== undefined ? omgeving.sleutel : gebruikSleutel();
  const gebruiker = afzender.email && sleutel ? pseudoniem(afzender.email, sleutel) : null;
  const nu = omgeving.nu ?? new Date();
  const events = maakEvents(meldingen, afzender, gebruiker, nu);
  if (events.length === 0) return 0;

  const { dag, uur } = dagEnUur(nu);
  await omgeving.store.schrijf(`ruw/${dag}/${uur}/${nu.getTime()}-${randomBytes(4).toString("hex")}.json`, { events });
  return events.length;
}
