import { after } from "next/server";

import { verifySession } from "@/lib/auth";

import type { EigVan, EventNaam } from "./events";
import { blobGebruikStore } from "./store";
import { registreer, type Melding } from "./vastleggen";

/**
 * Meten vanuit een API-route: `trackServer(req, "rapport_opgeslagen")`.
 * Gebruik dit voor kernacties die toch al via de server lopen (genereren,
 * opslaan, exporteren, delen): dat is betrouwbaarder dan de browser.
 *
 * - **De collega** komt uit het sessiecookie van het request.
 * - **De tool** komt uit de pagina waar het verzoek vandaan kwam (de
 *   `Referer`), of uit `tool` als je die meegeeft. Geef `tool` mee als een
 *   route ook zonder pagina wordt aangeroepen (zoals een download-link).
 * - **Opslaan** gebeurt met `after()`, dus het antwoord wacht er niet op. Een
 *   fout bij het meten breekt de route nooit.
 */

function sessieEmail(req: Request): string | null {
  const cookie = req.headers.get("cookie") ?? "";
  const token = /(?:^|;\s*)psv_session=([^;]+)/.exec(cookie)?.[1];
  if (!token) return null;
  try {
    return verifySession(decodeURIComponent(token))?.email ?? null;
  } catch {
    return null;
  }
}

function herkomstPad(req: Request): string | null {
  const referer = req.headers.get("referer");
  if (!referer) return null;
  try {
    const url = new URL(referer);
    return url.origin === new URL(req.url).origin ? url.pathname : null;
  } catch {
    return null;
  }
}

/** Legt vast en slikt elke fout in; voor `after()` en `waitUntil()`. */
export async function legVast(email: string | null, meldingen: Melding[], bron: "server" = "server"): Promise<void> {
  try {
    await registreer({ store: blobGebruikStore() }, { email, bron }, meldingen);
  } catch (err) {
    console.warn("[gebruik] Vastleggen mislukt:", err instanceof Error ? err.message : err);
  }
}

export function trackServer<N extends EventNaam>(
  req: Request,
  naam: N,
  opties: { tool?: string; eig?: EigVan<N> } = {}
): void {
  try {
    const email = sessieEmail(req);
    const pad = herkomstPad(req) ?? opties.tool;
    if (!pad) {
      console.warn(`[gebruik] ${naam}: geen pagina bekend; geef \`tool\` mee aan trackServer.`);
      return;
    }
    const melding: Melding = { naam, pad, tool: opties.tool, eig: opties.eig };
    after(() => legVast(email, [melding]));
  } catch (err) {
    // Buiten een request (zoals in een test) bestaat `after()` niet; meten mag nooit iets breken.
    console.warn("[gebruik] trackServer overgeslagen:", err instanceof Error ? err.message : err);
  }
}
