import type { AdaptiveCard, Destination, SendResult, Transport } from "../types";

/**
 * Bezorgen via een eigen Teams-bot. Nog niet gebouwd; het contract staat, zodat
 * bronnen en router niet veranderen als dit er komt.
 *
 * TODO: Azure Bot (app-ID en secret in env vars), Teams-app-manifest met de
 * bot, en bij installatie (`conversationUpdate`) de conversation reference
 * opslaan onder `config.conversationKey`. Dan hier met Bot Framework een
 * proactief bericht sturen naar die conversatie, met de kaart als attachment.
 * Zie `docs/meldingen.md`.
 */
export function botTransport(): Transport {
  return {
    async send(destination: Destination, _card: AdaptiveCard): Promise<SendResult> {
      void _card;
      return { ok: false, tries: 0, error: `Het bot-transport bestaat nog niet (bestemming ${destination.id}).` };
    },
  };
}
