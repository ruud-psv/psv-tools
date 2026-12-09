import { todayInAmsterdam } from "@/lib/ringside/seat-state";

/**
 * Regels voor de analyse van elke ochtend op `/yves/paid-ads`
 * (`app/api/yves/paid-ads/dagelijks/route.ts`).
 */

/** Is dit een analyse van vandaag (in Nederland) van het hele account? Dan slaat de ochtend hem over. */
export function alVanVandaag(analyse: { gemaakt: string; focus: string } | null, vandaag: string): boolean {
  if (!analyse || analyse.focus) return false;
  return todayInAmsterdam(new Date(analyse.gemaakt)) === vandaag;
}
