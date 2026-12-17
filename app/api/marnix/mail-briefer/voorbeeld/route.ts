import { NextRequest, NextResponse } from "next/server";

import { vandaag } from "@/lib/asana/taak-brief";
import { leesBriefing } from "@/lib/mail-briefer/brief";
import { briefingVoorbeeld } from "@/lib/mail-briefer/voorbeeld";
import { voorbeeldUitExport } from "@/lib/maileon/concept";
import { getVoorbeeld, isVoorbeeldId, nieuwVoorbeeldId, saveVoorbeeld } from "@/lib/maileon/concept-opslag";
import { voorbeeldPad } from "@/lib/maileon/concept-zetten";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * Het voorbeeld voor stap 2 en 3 van de Mail Briefer: `POST { briefing }`.
 * Met dezelfde regels als de automaat, zonder netwerk. Met `deel: true` komt
 * er ook een deellink (`/share/mail/<id>`, zonder login, 60 dagen), zodat je
 * het voorbeeld aan een collega kunt laten zien zonder testmail. Met `deelId`
 * werkt hij die link bij, als het een link van de briefer is.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = ((await req.json().catch(() => null)) ?? {}) as { briefing?: unknown; deel?: unknown; deelId?: unknown };
  const briefing = leesBriefing(body.briefing);
  const voorbeeld = briefingVoorbeeld(briefing, { vandaag: vandaag() });
  const { html, ...antwoord } = voorbeeld;
  if (body.deel !== true) return NextResponse.json(antwoord);

  if (!html) return NextResponse.json({ ...antwoord, error: "Er is nog geen voorbeeld om te delen." }, { status: 400 });
  try {
    const eerder = typeof body.deelId === "string" && isVoorbeeldId(body.deelId) ? await getVoorbeeld(body.deelId) : null;
    const id = eerder?.tool === "mail-briefer" ? eerder.id : nieuwVoorbeeldId();
    await saveVoorbeeld({
      id,
      html: voorbeeldUitExport(html, voorbeeld.onderwerp, voorbeeld.previewTekst),
      bron: "export",
      mailingId: 0,
      bijgewerkt: new Date().toISOString(),
      tool: "mail-briefer",
    });
    return NextResponse.json({ ...antwoord, deel: { id, pad: voorbeeldPad(id) } });
  } catch (err) {
    console.error("[mail-briefer/voorbeeld] deellink:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ...antwoord, error: "De deellink kon niet worden gemaakt." }, { status: 500 });
  }
}
