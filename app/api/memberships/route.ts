import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { membershipStatus } from "@/lib/memberships/status";
import { readMembershipState, readMembershipSummary } from "@/lib/memberships/store";

/**
 * De cijfers van de memberships, zoals de cron ze na het inlezen heeft
 * uitgerekend (`lib/memberships/analysis.ts`), met de stand van het inlezen.
 * Alleen aantallen.
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authError = authorize(req.cookies.get("psv_session")?.value);
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  try {
    const [summary, state] = await Promise.all([readMembershipSummary(), readMembershipState()]);
    return NextResponse.json(
      { status: membershipStatus(state), summary },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("[memberships]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "De memberships konden niet worden geladen." },
      { status: 500 }
    );
  }
}
