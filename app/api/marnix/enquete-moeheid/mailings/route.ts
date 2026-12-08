import { NextRequest, NextResponse } from "next/server";

import type { MailingsBestand } from "@/lib/enquete-moeheid/ophalen";
import { PADEN } from "@/lib/enquete-moeheid/opslag";
import { blobOpslag } from "@/lib/enquete-moeheid/opslag-blob";
import { foutAntwoord } from "@/lib/enquete-moeheid/server";
import { alleenAdmins } from "@/lib/marnix/toegang";

/**
 * De include-keuzes uit de review. De pagina stuurt steeds de hele set
 * aangevinkte mailing-ID's, zodat snel na elkaar klikken niets kwijtraakt.
 */

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = (await req.json().catch(() => null)) as { include?: unknown } | null;
  if (!body || !Array.isArray(body.include) || !body.include.every((id) => Number.isInteger(id))) {
    return NextResponse.json({ error: "Stuur de aangevinkte mailing-ID's als lijst." }, { status: 400 });
  }
  const aan = new Set(body.include as number[]);
  try {
    const opslag = blobOpslag();
    const bestand = await opslag.leesJson<MailingsBestand>(PADEN.mailings);
    if (!bestand) return NextResponse.json({ error: "Zoek eerst mailings." }, { status: 409 });
    bestand.mailings = bestand.mailings.map((m) => ({ ...m, include: aan.has(m.mailingId) }));
    await opslag.schrijfJson(PADEN.mailings, bestand);
    return NextResponse.json({ aangevinkt: bestand.mailings.filter((m) => m.include).length });
  } catch (err) {
    return foutAntwoord(err, "Opslaan");
  }
}
