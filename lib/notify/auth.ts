import { timingSafeEqual } from "node:crypto";

/**
 * Toegang tot de routes van de notificatielaag zonder sessie: de scheduler
 * (`CRON_SECRET`) en externe systemen zoals n8n (`NOTIFY_INBOUND_SECRET`).
 * `Authorization: Bearer <geheim>` of `x-cron-secret`/`x-notify-secret`. Werkt
 * met elke scheduler (Vercel Cron nu, straks Azure).
 */

export const MIN_SECRET_LENGTH = 32;

function gelijk(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function heeftGeheim(headers: Headers, geheim: string | undefined, extraHeader: string): boolean {
  const verwacht = geheim?.trim();
  if (!verwacht) return false;
  const auth = headers.get("authorization");
  const gegeven = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : (headers.get(extraHeader)?.trim() ?? "");
  return gegeven.length > 0 && gelijk(gegeven, verwacht);
}
