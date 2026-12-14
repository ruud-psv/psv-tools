# PSV Tools

Interne tools van PSV (Next.js op Vercel). Documentatie per tool staat in `docs/`.

## PSV Play (JW Player)

Inzichten in PSV Play op `/dashboard/psv-play` en MCP-tools op `/api/mcp/psv-play`.
Alles staat in [`docs/psv-play.md`](docs/psv-play.md); kort:

- **Env vars**: `JWPLAYER_SECRET` (staat al in Vercel), optioneel `JWPLAYER_SITE_IDS`
  (`KhctZQO0:PSV Play,…`; standaard PSV Play), `MCP_PSVPLAY_TOKEN` voor de MCP-server, en de
  bestaande `CRON_SECRET` en `BLOB_READ_WRITE_TOKEN`.
- **Capability probe**: draait op Vercel bij de eerste vraag, elke maandag, en met de hand via
  `/api/psv-play/probe?opnieuw=1`. De uitkomst staat in Blob en bepaalt wat de pagina en de tools
  tonen. Uitkomst (23 november 2026): alles beschikbaar, ook de premium-dimensies en de
  afhaakcurve, behalve de OTT-bron (PSV Play is geen JW App). Data vanaf 8 april 2025.
- **Tags voor de redactie**: `type:` (persconferentie, oefenwedstrijd, docu, interview,
  behind-the-scenes, samenvatting), `team:` (psv1, vrouwen, jong, jeugd) en `seizoen:` (zoals
  `2026-27`). Zonder `type:` valt een video onder Ongecategoriseerd.
- **Backfill**: `CRON_SECRET=… node scripts/jwplayer-backfill.mjs begin` (of een startdatum).
- **Beperkingen**: datums zijn JW-datums (US Eastern; een dag loopt bij ons van 06.00 tot
  06.00 uur), unieke kijkers zijn een benadering en niet optelbaar, percentage-completes alleen
  voor video's langer dan 30 seconden, en premium-onderdelen vragen mogelijk JW Enterprise.

## Meldingen naar Teams

Een generieke laag die meldingen naar Teams stuurt; de eerste bron is Maileon (een mailing is
ingepland of verzet). Beheer op `/dashboard/beheer?tab=meldingen`. Alles staat in
[`docs/meldingen.md`](docs/meldingen.md); kort:

- **Een bron toevoegen**: (1) `lib/notify/sources/<bron>.ts` met een `NotificationSource`
  (`id`, `detect()`); (2) topics `<bron>.<ding>.<gebeurtenis>`, een stabiele `dedupeKey` en een
  `version` voor wijzigingen; (3) registreren in `lib/notify/sources/index.ts`; (4) een test
  ernaast; (5) deployen, `/api/cron/notify?dryRun=1` bekijken en in Beheer een route toevoegen.
- **Een Workflows-webhook als bestemming**: in Teams de Workflow "Post to a channel when a webhook
  request is received" aanmaken, de URL in Vercel zetten als `TEAMS_WEBHOOK_<NAAM>`, in Beheer een
  bestemming met die env var toevoegen, **Testbericht sturen**, en een route toevoegen.
- **Bot-transport (later)**: een Azure Bot met Entra-app-registratie, een Teams-app-manifest met
  die bot, en bij installatie de conversation reference opslaan; daarna `transports/bot.ts`
  invullen. Bronnen en router veranderen niet.
- **Env vars**: `NOTIFY_INBOUND_SECRET` (voor `/api/notify`, n8n), `TEAMS_WEBHOOK_*`, en de
  bestaande `CRON_SECRET` en `MAILEON_API_KEY*`.

## Gebruik meten

PSV Tools telt paginaweergaven en per tool wat er gebeurt (acties), zonder externe dienst, en
toont de totalen alleen aan admins in Beheer > Gebruik (`/dashboard/beheer?tab=gebruik`).
Alles staat in [`docs/gebruik.md`](docs/gebruik.md); kort:

- **Standaard uit.** Een admin zet het aan in Beheer > Gebruik.
- **Een nieuwe tool**: paginaweergaven gaan vanzelf. Zet de events in `EVENTS_PER_TOOL` in
  `lib/gebruik/events.ts` en verstuur ze met `trackServer()` (API-route) of `track()`
  (browser). `lib/gebruik/events.test.ts` faalt als dat ontbreekt.
- **Privacy**: geen namen of e-mailadressen, alleen een code per collega en alleen totalen.
- **Modelgebruik** (Beheer > Gebruik > Modelgebruik): per tool de prompts, tokens en modellen
  van Claude. Een nieuwe plek die Claude aanroept, meet met `telModelgebruik()` of
  `meetModelgebruik()` uit `lib/modellen/meten.ts`; `lib/modellen/gebruik.test.ts` faalt als dat
  ontbreekt.
- **Env vars**: optioneel `GEBRUIK_SECRET` (anders afgeleid van `SESSION_SECRET`), en de
  bestaande `CRON_SECRET` en `BLOB_READ_WRITE_TOKEN`.

## Tests

```bash
npm test
```
