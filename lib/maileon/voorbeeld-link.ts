import { createHmac, timingSafeEqual } from "node:crypto";

import { isAccountId, type MaileonAccountId } from "./accounts";

/**
 * Deellink naar het voorbeeld van een mailing in Maileon, voor de melding in
 * Teams. Maileon heeft zelf geen openbare link voor een mailing die nog niet
 * verstuurd is; deze link haalt het voorbeeld bij elk bezoek live op.
 *
 * Het token zegt alleen welk account, welke mailing en tot wanneer. Het is
 * ondertekend met `SESSION_SECRET` (met een eigen afgeleide sleutel, zodat het
 * nooit als sessie of andere deellink kan gelden). Zonder handtekening kon
 * iedereen met een mailing-ID een voorbeeld opvragen.
 */

/** Zo lang werkt een link na het versturen van de melding. */
export const LINK_DAGEN = 60;

export interface VoorbeeldDoel {
  account: MaileonAccountId;
  mailingId: number;
}

function sleutel(secret: string | undefined): Buffer {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is niet geconfigureerd of te kort.");
  return createHmac("sha256", Buffer.from(secret, "hex")).update("deellink:maileon-voorbeeld").digest();
}

function teken(payload: string, secret: string | undefined): string {
  return createHmac("sha256", sleutel(secret)).update(payload).digest("base64url");
}

export function maakVoorbeeldToken(
  doel: VoorbeeldDoel,
  opties: { nu?: Date; secret?: string } = {}
): string {
  const secret = opties.secret ?? process.env.SESSION_SECRET;
  const tot = Math.floor((opties.nu ?? new Date()).getTime() / 1000) + LINK_DAGEN * 86_400;
  const payload = Buffer.from(JSON.stringify({ a: doel.account, m: doel.mailingId, x: tot })).toString("base64url");
  return `${payload}.${teken(payload, secret)}`;
}

export type TokenUitkomst = { ok: true; doel: VoorbeeldDoel } | { ok: false; reden: "ongeldig" | "verlopen" };

export function leesVoorbeeldToken(
  token: string | null | undefined,
  opties: { nu?: Date; secret?: string } = {}
): TokenUitkomst {
  const secret = opties.secret ?? process.env.SESSION_SECRET;
  if (!token || token.length > 300) return { ok: false, reden: "ongeldig" };
  const [payload, handtekening, ...rest] = token.split(".");
  if (!payload || !handtekening || rest.length) return { ok: false, reden: "ongeldig" };
  try {
    const verwacht = Buffer.from(teken(payload, secret));
    const gekregen = Buffer.from(handtekening);
    if (verwacht.length !== gekregen.length || !timingSafeEqual(verwacht, gekregen)) return { ok: false, reden: "ongeldig" };
    const { a, m, x } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { a?: unknown; m?: unknown; x?: unknown };
    if (!isAccountId(a) || typeof m !== "number" || !Number.isSafeInteger(m) || m <= 0 || typeof x !== "number") {
      return { ok: false, reden: "ongeldig" };
    }
    if ((opties.nu ?? new Date()).getTime() / 1000 > x) return { ok: false, reden: "verlopen" };
    return { ok: true, doel: { account: a, mailingId: m } };
  } catch {
    return { ok: false, reden: "ongeldig" };
  }
}
