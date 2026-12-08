import { NextRequest, NextResponse } from "next/server";

import { MIN_SECRET_LENGTH, heeftGeheim } from "@/lib/notify/auth";
import { dispatch } from "@/lib/notify/dispatch";
import { renderCard } from "@/lib/notify/render/adaptive-card";
import { parseInbound } from "@/lib/notify/schema";
import { blobNotifyStore } from "@/lib/notify/store";
import { standaardTransports } from "@/lib/notify/transports";

/**
 * Meldingen van buiten, zoals n8n: POST een `Notification` (of een lijst, of
 * `{ notifications: [...] }`) met `Authorization: Bearer <NOTIFY_INBOUND_SECRET>`.
 * De melding gaat langs dezelfde routes, ontdubbeling en log als de cron. Wat
 * mislukt, probeert de cron opnieuw. Schema: `lib/notify/schema.ts`; uitleg:
 * `docs/meldingen.md`.
 *
 * `?dryRun=1`: niets versturen of bewaren; geeft de kaarten terug.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const geheim = process.env.NOTIFY_INBOUND_SECRET?.trim();
  if (!geheim || geheim.length < MIN_SECRET_LENGTH) {
    return NextResponse.json({ error: `Deze route staat uit: NOTIFY_INBOUND_SECRET ontbreekt of is korter dan ${MIN_SECRET_LENGTH} tekens.` }, { status: 503 });
  }
  if (!heeftGeheim(req.headers, geheim, "x-notify-secret")) {
    return NextResponse.json({ error: "Ongeldig of ontbrekend geheim." }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="psv-tools"' } });
  }

  const body = await req.json().catch(() => undefined);
  if (body === undefined) return NextResponse.json({ error: "De body is geen geldige JSON." }, { status: 400 });
  const invoer = parseInbound(body);
  if (!invoer.ok) return NextResponse.json({ error: invoer.error }, { status: 400 });

  const dryRun = req.nextUrl.searchParams.get("dryRun") === "1";
  const store = blobNotifyStore();
  try {
    const results = await dispatch({ store, transportFor: standaardTransports() }, invoer.notifications, { dryRun });
    return NextResponse.json({
      dryRun,
      results,
      ...(dryRun && { cards: invoer.notifications.map((n) => ({ dedupeKey: n.dedupeKey, card: renderCard(n) })) }),
    });
  } catch (err) {
    console.error("[notify/inbound] mislukt:", err);
    return NextResponse.json({ error: "Versturen is mislukt. Probeer het later opnieuw." }, { status: 500 });
  }
}
