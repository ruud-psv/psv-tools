import { NextRequest, NextResponse } from "next/server";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { beslis, type Learning, type LearningBesluit } from "@/lib/yves/learnings";
import { leesLearnings, wijzigLearnings } from "@/lib/yves/opslag";

/**
 * De learnings van `/yves/paid-ads` (zie `lib/yves/learnings.ts`).
 * - GET: de voorgestelde en de goedgekeurde learnings.
 * - POST `{ id, besluit, tekst? }`: goedkeuren (eventueel met een aangepaste
 *   tekst), afwijzen, of een goedgekeurde verwijderen.
 */

export const dynamic = "force-dynamic";

const BESLUITEN: LearningBesluit[] = ["goedkeuren", "afwijzen", "verwijderen"];

function zichtbaar(learnings: Learning[]) {
  return { learnings: learnings.filter((l) => l.status !== "afgewezen") };
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json(zichtbaar(await leesLearnings()));
  } catch (err) {
    console.error("[yves/paid-ads/learnings]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De learnings konden niet worden gelezen." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; besluit?: unknown; tekst?: unknown };
  if (typeof body.id !== "string" || !BESLUITEN.includes(body.besluit as LearningBesluit)) {
    return NextResponse.json({ error: "Ongeldige aanvraag." }, { status: 400 });
  }
  const id = body.id;
  const besluit = body.besluit as LearningBesluit;
  const tekst = typeof body.tekst === "string" ? body.tekst : undefined;
  let fout: string | null = null;
  try {
    const learnings = await wijzigLearnings((huidig) => {
      const uit = beslis(huidig, id, besluit, sessie.email, new Date(), tekst);
      if ("fout" in uit) {
        fout = uit.fout;
        return null;
      }
      return uit;
    });
    if (!learnings) return NextResponse.json({ error: fout ?? "Dit kon niet." }, { status: 409 });
    return NextResponse.json(zichtbaar(learnings));
  } catch (err) {
    console.error("[yves/paid-ads/learnings]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Het besluit kon niet worden bewaard. Probeer het opnieuw." }, { status: 500 });
  }
}
