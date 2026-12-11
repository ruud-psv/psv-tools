import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";

import { alleenAdmins } from "@/lib/marnix/toegang";
import { ConnectorConfigError } from "@/lib/paid-ads/connectors/types";
import { AnalyseDataFout } from "@/lib/yves/advertentiesets-ophalen";
import { maakAnalyse } from "@/lib/yves/analyse-maken";
import { MetaMcpConfigFout, metaMcpToken } from "@/lib/yves/meta-mcp-lijst";
import { leesLaatsteAnalyse } from "@/lib/yves/opslag";

/**
 * De analyse op `/yves/paid-ads`. GET geeft de laatste; POST maakt een nieuwe
 * met de knop "Nieuwe analyse" (`maakAnalyse` in `lib/yves/analyse-maken.ts`).
 * Elke ochtend maakt `app/api/yves/paid-ads/dagelijks/route.ts` er ook een.
 *
 * Het antwoord van POST komt binnen als regels JSON: `{t:"fase",d}`,
 * `{t:"tool",id,naam}`, `{t:"resultaat",id,fout,melding?}`,
 * `{t:"klaar",analyse}` of `{t:"fout",d}`.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_FOCUS = 100;

/** Een foutmelding voor de pagina. */
function analyseFout(error: unknown): string {
  return error instanceof MetaMcpConfigFout || error instanceof AnalyseDataFout || error instanceof ConnectorConfigError
    ? error.message
    : error instanceof Anthropic.RateLimitError
      ? "Het is even druk. Probeer het over een minuut opnieuw."
      : error instanceof Anthropic.BadRequestError
        ? `De Claude API weigerde het verzoek: ${error.message.slice(0, 300)}`
        : "De analyse is niet gelukt. Probeer het opnieuw.";
}

export async function GET(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;
  try {
    return NextResponse.json({ analyse: await leesLaatsteAnalyse() });
  } catch (err) {
    console.error("[yves/paid-ads/analyse] lezen mislukt:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "De laatste analyse kon niet worden gelezen." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const sessie = await alleenAdmins(req);
  if ("error" in sessie) return sessie.error;

  const body = (await req.json().catch(() => ({}))) as { focus?: unknown };
  const focus = typeof body.focus === "string" ? body.focus.replace(/\s+/g, " ").trim().slice(0, MAX_FOCUS) : "";

  try {
    metaMcpToken();
  } catch (err) {
    if (err instanceof MetaMcpConfigFout) return NextResponse.json({ error: err.message }, { status: 503 });
    throw err;
  }

  const encoder = new TextEncoder();
  const afgebroken = new AbortController();
  req.signal.addEventListener("abort", () => afgebroken.abort());

  const stroom = new ReadableStream<Uint8Array>({
    async start(controller) {
      const stuur = (regel: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(regel)}\n`));
      try {
        const analyse = await maakAnalyse({ focus, door: sessie.email, signal: afgebroken.signal, melden: stuur });
        stuur({ t: "klaar", analyse });
      } catch (error) {
        if (afgebroken.signal.aborted) return;
        if (error instanceof Anthropic.APIError) console.error("[yves/paid-ads/analyse]", error.status, error.message);
        else console.error("[yves/paid-ads/analyse]", error instanceof Error ? error.message : error);
        stuur({ t: "fout", d: analyseFout(error) });
      }
      controller.close();
    },
    cancel() {
      afgebroken.abort();
    },
  });

  return new Response(stroom, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
