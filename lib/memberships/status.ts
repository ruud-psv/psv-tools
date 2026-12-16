/**
 * Waar het inlezen van de memberships staat, voor de pagina en de inleesroute.
 *
 * De voortgang staat in `state.json` (`MembershipProgress`), zodat de pagina
 * het grote databestand niet hoeft te lezen.
 */

import type { MembershipChecks, MembershipData } from "./data";
import { isMembershipLocked, type MembershipState } from "./store";

export type MembershipPhase = "leeg" | "producten" | "verkoop" | "klaar";

export interface MembershipProgress {
  products: number;
  salesRead: number;
  salesComplete: boolean;
  salesCaughtUpAt: string | null;
  /** Bewaarde geldige periodes. */
  periods: number;
  checks: MembershipChecks;
}

export interface MembershipStatus extends MembershipProgress {
  phase: MembershipPhase;
  running: boolean;
  lastRunAt: string | null;
  lastError: string | null;
}

export function progressOf(data: MembershipData): MembershipProgress {
  return {
    products: data.productIds.length,
    salesRead: data.salesRead,
    salesComplete: data.salesComplete,
    salesCaughtUpAt: data.salesCaughtUpAt,
    periods: Object.keys(data.rows).length,
    checks: { ...data.checks },
  };
}

export function membershipStatus(state: MembershipState): MembershipStatus {
  const progress: MembershipProgress = state.progress ?? {
    products: 0,
    salesRead: 0,
    salesComplete: false,
    salesCaughtUpAt: null,
    periods: 0,
    checks: { missingDates: 0, missingOwner: 0, unknownProduct: 0 },
  };
  const phase: MembershipPhase = !state.progress
    ? "leeg"
    : !progress.products
      ? "producten"
      : progress.salesComplete
        ? "klaar"
        : "verkoop";
  return {
    ...progress,
    phase,
    running: isMembershipLocked(state),
    lastRunAt: state.lastRunAt,
    lastError: state.lastError,
  };
}
