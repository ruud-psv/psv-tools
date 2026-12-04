import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, requireAdmin } from "@/lib/api-admin";
import { STANDAARD, leesInstellingen } from "@/lib/contactdruk/instellingen";
import {
  readContactdrukInstellingenStrict,
  resetContactdrukInstellingen,
  writeContactdrukInstellingen,
} from "@/lib/contactdruk/instellingen-store";

/**
 * De instellingen van Contactdruk (doelgroepen, niet meetellen,
 * wedstrijdagenda's), voor admins op de pagina zelf. Lezen, opslaan, en terug
 * naar de standaard (DELETE). Alleen admins (`ADMIN_API` in `lib/access.ts`,
 * en hier nog een keer). De werkwijze van het advies is een vaardigheid
 * (Beheer > Assistent).
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  try {
    return NextResponse.json({ instellingen: await readContactdrukInstellingenStrict(), standaard: STANDAARD });
  } catch (err) {
    console.error("[beheer/contactdruk] lezen mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De instellingen konden niet worden geladen. Probeer het opnieuw." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  const body = await readJsonBody(req);
  const gelezen = leesInstellingen(body);
  if ("fout" in gelezen) return NextResponse.json({ error: gelezen.fout }, { status: 400 });
  const instellingen = { ...gelezen.instellingen, bijgewerktOp: new Date().toISOString(), bijgewerktDoor: admin.email };
  try {
    await writeContactdrukInstellingen(instellingen);
  } catch (err) {
    console.error("[beheer/contactdruk] opslaan mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Opslaan mislukt. Probeer het opnieuw." }, { status: 500 });
  }
  return NextResponse.json({ instellingen });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  try {
    await resetContactdrukInstellingen();
  } catch (err) {
    console.error("[beheer/contactdruk] terugzetten mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Terugzetten mislukt. Probeer het opnieuw." }, { status: 500 });
  }
  return NextResponse.json({ instellingen: STANDAARD });
}
