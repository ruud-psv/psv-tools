import { NextRequest, NextResponse } from "next/server";

import { isAccountId, sleutelNaam, sleutelVoor, type MaileonAccountId } from "@/lib/maileon/accounts";

const BASE_URL = "https://api.maileon.com/1.0";
const MAILEON_MIME = "application/vnd.maileon.api+xml";

function getAuthHeader(account: MaileonAccountId): string | null {
  const key = sleutelVoor(account);
  if (!key) return null;
  return `Basic ${Buffer.from(key).toString("base64")}`;
}

export async function GET(req: NextRequest) {
  const mailingId = req.nextUrl.searchParams.get("mailingId");
  if (!mailingId || !/^\d+$/.test(mailingId)) {
    return NextResponse.json({ error: "Invalid mailingId" }, { status: 400 });
  }
  // Mailing-id's zijn per account; zonder account het PSV-account, zoals vroeger.
  const account = req.nextUrl.searchParams.get("account") ?? "psv";
  if (!isAccountId(account)) {
    return NextResponse.json({ error: "Onbekend account" }, { status: 400 });
  }

  const auth = getAuthHeader(account);
  if (!auth) {
    console.error(`[maileon/archive] ${sleutelNaam(account)} niet geconfigureerd.`);
    return NextResponse.json({ error: "Server configuratie fout" }, { status: 500 });
  }

  try {
    const res = await fetch(`${BASE_URL}/mailings/${mailingId}/archiveurl`, {
      headers: { Authorization: auth, Accept: MAILEON_MIME },
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(`[maileon/archive] Maileon API ${res.status}: ${text.slice(0, 500)}`);
      return NextResponse.json({ error: "Ophalen van archive URL mislukt" }, { status: 502 });
    }

    const text = await res.text();

    // Extract URL from XML: <archive_url>...</archive_url> or plain text
    const match = text.match(/<archive_url[^>]*>\s*(https?:\/\/[^\s<]+)\s*<\/archive_url>/i)
      ?? text.match(/<archiveurl[^>]*>\s*(https?:\/\/[^\s<]+)\s*<\/archiveurl>/i)
      ?? text.match(/(https?:\/\/\S+)/);

    const archiveUrl = match?.[1]?.trim() ?? text.trim();

    if (!archiveUrl.startsWith("http")) {
      return NextResponse.json({ error: "Geen geldige archive URL ontvangen" }, { status: 502 });
    }

    return NextResponse.json({ archiveUrl });
  } catch (err) {
    console.error("[maileon/archive] Ophalen mislukt:", err);
    return NextResponse.json({ error: "Ophalen mislukt" }, { status: 502 });
  }
}
