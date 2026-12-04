import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, requireAdmin } from "@/lib/api-admin";
import { STANDAARD, leesVaardigheid } from "@/lib/contactdruk/vaardigheid";
import {
  readContactdrukVaardigheidStrict,
  resetContactdrukVaardigheid,
  writeContactdrukVaardigheid,
} from "@/lib/contactdruk/vaardigheid-store";

/**
 * Beheer > Vaardigheden: de vaste vaardigheden van tools. Nu één: het
 * Contactdruk-advies. Lezen, opslaan, en terug naar de standaard (DELETE).
 * Alleen admins (`ADMIN_API` in `lib/access.ts`, en hier nog een keer).
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  try {
    return NextResponse.json({ contactdruk: await readContactdrukVaardigheidStrict(), standaard: STANDAARD });
  } catch (err) {
    console.error("[beheer/vaardigheden] lezen mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De vaardigheid kon niet worden geladen. Probeer het opnieuw." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  const body = await readJsonBody(req);
  const gelezen = leesVaardigheid(body);
  if ("fout" in gelezen) return NextResponse.json({ error: gelezen.fout }, { status: 400 });
  const vaardigheid = { ...gelezen.vaardigheid, bijgewerktOp: new Date().toISOString(), bijgewerktDoor: admin.email };
  try {
    await writeContactdrukVaardigheid(vaardigheid);
  } catch (err) {
    console.error("[beheer/vaardigheden] opslaan mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Opslaan mislukt. Probeer het opnieuw." }, { status: 500 });
  }
  return NextResponse.json({ contactdruk: vaardigheid });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return admin.error;
  try {
    await resetContactdrukVaardigheid();
  } catch (err) {
    console.error("[beheer/vaardigheden] terugzetten mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Terugzetten mislukt. Probeer het opnieuw." }, { status: 500 });
  }
  return NextResponse.json({ contactdruk: STANDAARD });
}
