import { NextResponse } from "next/server";

export function fout(err: unknown, standaard: string, status = 502) {
  return NextResponse.json({ error: err instanceof Error ? err.message : standaard }, { status });
}

export async function leesJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const ongeldig = () => NextResponse.json({ error: "Kon de aanvraag niet lezen." }, { status: 400 });
