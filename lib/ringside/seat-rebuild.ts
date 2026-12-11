/**
 * Een nieuwe opbouw van de stoelstatus na een ververste dataset.
 *
 * SeatGeek ververst af en toe een hele dataset. Ringside meldt dat met HTTP
 * 205, en dan moet de stroom opnieuw vanaf het begin gelezen worden. Vroeger
 * gooide de ingest de tickets (of stoelen) meteen weg en vulde ze in dezelfde
 * bestanden weer aan. Dat duurt uren, en al die tijd lazen de pagina's een
 * halve stoelstatus: zonder tickets leek bijna het hele stadion vrij, het
 * aanbod in de vrije verkoop schoot omhoog en zakte daarna weer alsof alles in
 * korte tijd verkocht werd.
 *
 * Nu bouwt de ingest apart opnieuw op (`work`), en de pagina's houden de vorige
 * stand (`live`) tot elke ververste stroom weer tot het eind gelezen is. Net als
 * de verkoop per dag (`sales-ingest.ts`).
 *
 * Puur, zodat het te testen is.
 */

export interface SeatRebuild {
  /** Moet deze stroom nog tot het eind gelezen worden? */
  manifests: boolean;
  sales: boolean;
  /** Wanneer de opbouw begon. */
  startedAt: string;
  /** Regels gelezen sinds het begin, voor de voortgang. */
  read: number;
}

export interface StreamOutcome {
  rows: number;
  reachedEnd: boolean;
  reset: boolean;
}

export interface RebuildStep {
  /** De opbouw na deze run; `null` als er geen (meer) is. */
  rebuild: SeatRebuild | null;
  /** Deze run maakte de opbouw af: hij moet `live` worden. */
  publish: boolean;
}

/**
 * Hoe een run de opbouw verandert.
 *
 * Een opbouw begint alleen als er een complete stand is om te bewaren
 * (`liveComplete`). Bij de allereerste vulling is er niets om te houden: dan
 * vult de ingest gewoon aan in `live`, zoals altijd.
 */
export function nextSeatRebuild(
  previous: SeatRebuild | null,
  liveComplete: boolean,
  manifests: StreamOutcome,
  sales: StreamOutcome,
  now: string
): RebuildStep {
  let rebuild: SeatRebuild | null = previous ? { ...previous } : null;
  if (!rebuild && liveComplete && (manifests.reset || sales.reset)) {
    rebuild = { manifests: false, sales: false, startedAt: now, read: 0 };
  }
  if (!rebuild) return { rebuild: null, publish: false };

  // De run waarin de verversing gemeld wordt, telt mee: wat de andere stroom
  // las, staat al in de opbouw.
  rebuild.read += manifests.rows + sales.rows;
  if (manifests.reset) rebuild.manifests = true;
  else if (manifests.reachedEnd) rebuild.manifests = false;
  if (sales.reset) rebuild.sales = true;
  else if (sales.reachedEnd) rebuild.sales = false;

  if (!rebuild.manifests && !rebuild.sales) return { rebuild: null, publish: true };
  return { rebuild, publish: false };
}
