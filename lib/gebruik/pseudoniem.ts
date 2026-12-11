import { createHmac } from "node:crypto";

import { normalizeEmail } from "@/lib/access";

/**
 * Een collega wordt in de cijfers een code van 16 tekens: HMAC-SHA256 van het
 * e-mailadres met een eigen geheim. Daarmee tellen we unieke en terugkerende
 * gebruikers, zonder dat er een e-mailadres of naam in de opslag staat. De app
 * toont de code nergens en rekent hem nooit terug.
 *
 * Het geheim is `GEBRUIK_SECRET`. Zonder die variabele wordt het afgeleid van
 * `SESSION_SECRET` (met een eigen label, dus het is niet hetzelfde geheim). Let
 * op: vervang je dat geheim, dan krijgt iedereen een nieuwe code en tellen
 * terugkerende gebruikers vanaf dat moment opnieuw.
 */

const LABEL = "psv-tools/gebruik/v1";

export function gebruikSleutel(env: Record<string, string | undefined> = process.env): string | null {
  const eigen = env.GEBRUIK_SECRET?.trim();
  if (eigen) return eigen;
  const sessie = env.SESSION_SECRET?.trim();
  if (sessie) return createHmac("sha256", sessie).update(LABEL).digest("hex");
  return null;
}

export function pseudoniem(email: string, sleutel: string): string {
  return createHmac("sha256", sleutel).update(normalizeEmail(email)).digest("hex").slice(0, 16);
}
