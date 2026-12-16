/**
 * Leest de memberships in uit Ringside: één run binnen een tijdsbudget.
 *
 * Ringside kan niet op product filteren. Een run doet daarom, elk vanaf zijn
 * eigen cursor:
 *
 * 1. **Producten** tot het eind: welke producten zijn memberships?
 * 2. **Verkoop** (`/v1/sales`): alleen de geldige membershipregels blijven
 *    bewaard. De eerste keer is dat de hele stroom (ruim 15 miljoen regels, een
 *    paar uur in een ketting van runs); daarna alleen wat erbij kwam.
 * 3. **Cijfers**: is de verkoop tot het eind gelezen, dan rekent de run de
 *    samenvatting voor de pagina uit (`analysis.ts`).
 *
 * Een HTTP 205 betekent dat SeatGeek de dataset ververst heeft: die stroom
 * begint dan opnieuw. De pagina houdt de vorige cijfers tot hij weer compleet is.
 */

import { readFeed } from "../ringside/feed";
import { todayInAmsterdam } from "../ringside/seat-state";
import { buildMembershipSummary } from "./analysis";
import {
  applyProducts,
  applySale,
  emptyMembershipData,
  type MembershipData,
  type ProductFeedRow,
  type SalesFeedRow,
} from "./data";
import {
  isMembershipLocked,
  readMembershipData,
  readMembershipState,
  writeMembershipData,
  writeMembershipState,
  writeMembershipSummary,
  type MembershipState,
} from "./store";
import { progressOf, type MembershipProgress } from "./status";

export interface MembershipRunOptions {
  force?: boolean;
  /** Alles opnieuw vanaf nul. De pagina houdt de vorige cijfers tot de doorloop klaar is. */
  restart?: boolean;
}

export interface MembershipRunResult {
  productsRead: number;
  salesRead: number;
  /** Alles is bijgewerkt tot het eind van de stromen. */
  done: boolean;
  /** De cijfers voor de pagina zijn opnieuw uitgerekend. */
  summarized: boolean;
  reset: boolean;
  /** Een fout onderweg; wat tot dan toe gelezen is, is wel opgeslagen. */
  error: string | null;
  /** De voortgang na deze run, voor `state.json`. */
  progress: MembershipProgress | null;
}

function restartSales(data: MembershipData): void {
  data.rows = {};
  data.salesCursor = null;
  data.salesRead = 0;
  data.salesComplete = false;
  data.checks = { missingDates: 0, missingOwner: 0, unknownProduct: 0 };
}

/**
 * Eén run: laden, lezen tot de deadline, opslaan. Gooit alleen als de opslag
 * niet te lezen of te schrijven is; een fout van Ringside staat in `error`.
 */
export async function runMembershipIngest(deadline: number, options: MembershipRunOptions = {}): Promise<MembershipRunResult> {
  let data = options.restart ? null : await readMembershipData();
  if (!data) data = emptyMembershipData();
  const current = data;

  const result: MembershipRunResult = {
    productsRead: 0,
    salesRead: 0,
    done: false,
    summarized: false,
    reset: false,
    error: null,
    progress: null,
  };

  try {
    const products = await readFeed<ProductFeedRow>(
      "/v1/products",
      current.productsCursor,
      deadline,
      (rows) => {
        result.productsRead += rows.length;
        applyProducts(current, rows);
      },
      (cursor) => (current.productsCursor = cursor)
    );
    current.productsRead += result.productsRead;
    if (products.reset) {
      // Bekende producten blijven staan; alleen opnieuw lezen.
      current.productsCursor = null;
      result.reset = true;
    }

    if (products.reachedEnd && current.productIds.length > 0 && Date.now() < deadline) {
      const sales = await readFeed<SalesFeedRow>(
        "/v1/sales",
        current.salesCursor,
        deadline,
        (rows) => {
          result.salesRead += rows.length;
          current.salesRead += rows.length;
          for (const row of rows) applySale(current, row);
        },
        (cursor) => (current.salesCursor = cursor)
      );
      if (sales.reset) {
        restartSales(current);
        result.reset = true;
      } else if (sales.reachedEnd) {
        current.salesComplete = true;
        current.salesCaughtUpAt = new Date().toISOString();
        result.done = true;
      }
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }

  // Ook na een fout: de cursors staan in hetzelfde bestand, dus wat gelezen is, blijft.
  await writeMembershipData(current);
  result.progress = progressOf(current);

  // De cijfers alleen uit een complete doorloop; anders zou een half ingelezen
  // stroom eruitzien als een daling.
  if (result.done) {
    await writeMembershipSummary(buildMembershipSummary(current, todayInAmsterdam()));
    result.summarized = true;
  }
  return result;
}

export type LockedMembershipOutcome =
  | { ran: false; state: MembershipState }
  | { ran: true; state: MembershipState; result: MembershipRunResult | null; error: string | null };

/** Doet één run onder het slot: twee runs tegelijk zouden elkaars werk overschrijven. */
export async function runLockedMembershipIngest(
  budgetMs: number,
  options: MembershipRunOptions = {}
): Promise<LockedMembershipOutcome> {
  const state = await readMembershipState();
  if (isMembershipLocked(state) && !options.force) return { ran: false, state };

  const deadline = Date.now() + budgetMs;
  state.runningUntil = new Date(deadline + 60_000).toISOString();
  await writeMembershipState(state);

  let result: MembershipRunResult | null = null;
  let error: string | null = null;
  try {
    result = await runMembershipIngest(deadline, options);
    error = result.error;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  if (error) console.error("[memberships]", error);

  state.runs += 1;
  if (result?.progress) state.progress = result.progress;
  state.lastRunAt = new Date().toISOString();
  state.lastError = error;
  state.runningUntil = null;
  await writeMembershipState(state);
  return { ran: true, state, result, error };
}
