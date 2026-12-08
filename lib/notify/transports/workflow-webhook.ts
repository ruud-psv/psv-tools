import type { AdaptiveCard, Destination, SendResult, Transport } from "../types";

/**
 * Bezorgt een kaart via een Teams Workflow ("When a Teams webhook request is
 * received" → "Post card in a chat or channel"). De URL staat in een env var
 * (`config.urlEnv`), nooit in de opslag: wie de URL heeft, kan in het kanaal
 * posten.
 *
 * Bij 429, 5xx of een netwerkfout één keer direct opnieuw. Wat dan nog
 * mislukt, probeert de volgende run opnieuw (zie `dispatch.ts`).
 */

const TIMEOUT_MS = 15_000;
const MAX_WACHT_MS = 5_000;

export interface WebhookDeps {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  wacht?: (ms: number) => Promise<void>;
}

export function webhookPayload(card: AdaptiveCard) {
  return {
    type: "message",
    attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", contentUrl: null, content: card }],
  };
}

function opnieuw(status: number): boolean {
  return status === 429 || status >= 500;
}

function wachttijd(res: Response): number {
  const s = Number(res.headers.get("retry-after"));
  return Number.isFinite(s) && s > 0 ? Math.min(s * 1000, MAX_WACHT_MS) : 1_000;
}

export function workflowWebhook(deps: WebhookDeps = {}): Transport {
  const env = deps.env ?? process.env;
  const doeFetch = deps.fetch ?? fetch;
  const wacht = deps.wacht ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  return {
    async send(destination: Destination, card: AdaptiveCard): Promise<SendResult> {
      if (destination.type !== "workflow_webhook") return { ok: false, tries: 0, error: "Verkeerd type bestemming." };
      const url = env[destination.config.urlEnv]?.trim();
      if (!url) return { ok: false, tries: 0, error: `${destination.config.urlEnv} is niet gezet.` };

      const body = JSON.stringify(webhookPayload(card));
      let laatste: SendResult = { ok: false, tries: 0 };
      for (let poging = 1; poging <= 2; poging++) {
        try {
          const res = await doeFetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            signal: AbortSignal.timeout(TIMEOUT_MS),
            cache: "no-store",
          });
          if (res.ok) return { ok: true, status: res.status, tries: poging };
          // De URL staat niet in de fout; de tekst van Teams wel, ingekort.
          const tekst = (await res.text().catch(() => "")).slice(0, 300);
          laatste = { ok: false, status: res.status, tries: poging, error: `Teams gaf ${res.status}${tekst ? `: ${tekst}` : ""}` };
          if (poging === 1 && opnieuw(res.status)) {
            await wacht(wachttijd(res));
            continue;
          }
          return laatste;
        } catch (err) {
          laatste = { ok: false, tries: poging, error: `Teams niet bereikbaar: ${err instanceof Error ? err.message : String(err)}` };
          if (poging === 1) {
            await wacht(1_000);
            continue;
          }
        }
      }
      return laatste;
    },
  };
}
