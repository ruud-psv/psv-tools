# Meldingen naar Teams

PSV Tools stuurt meldingen naar Microsoft Teams. De eerste bron is Maileon: zodra een
mailing is ingepland, komt er een kaart in het kanaal met het verzendmoment, het onderwerp,
de doelgroep en een knop naar het voorbeeld. Wordt de
mailing verzet, dan volgt "Mailing verplaatst".

Beheer: `/dashboard/beheer?tab=meldingen` (alleen admins).

## Hoe het werkt

```
bron (detect) ──► Notification ──► router (topic → bestemmingen) ──► renderer (Adaptive Card 1.5) ──► transport ──► Teams
                                         │
                                         └─► log (ontdubbelen, version, pogingen)
```

| Onderdeel | Bestand |
|---|---|
| Types (`Notification`, `NotificationSource`, `Transport`, `Destination`, `Route`, `LogEntry`) | `lib/notify/types.ts` |
| Validatie van meldingen van buiten en van Beheer (zod) | `lib/notify/schema.ts` |
| Bronnen en het register | `lib/notify/sources/` |
| Topic → bestemming (`maileon.*`, `*`) | `lib/notify/router.ts` |
| Kaart (Adaptive Card 1.5) | `lib/notify/render/adaptive-card.ts` |
| Tijden ("dinsdag 8 december, 21.00 uur", Nederlandse tijd) | `lib/notify/tijd.ts` |
| Transports: Workflow-webhook (werkt) en bot (TODO) | `lib/notify/transports/` |
| Ontdubbelen, versturen, loggen, opnieuw proberen, eerste run | `lib/notify/dispatch.ts` |
| Opslag (Vercel Blob) | `lib/notify/store.ts` |

### Routes

| Route | Wat | Toegang |
|---|---|---|
| `GET/POST /api/cron/notify` | Alle bronnen nagaan, routeren, versturen, loggen, mislukte opnieuw | `Authorization: Bearer <CRON_SECRET>` (of `x-cron-secret`), of een admin |
| `POST /api/notify` | Meldingen van buiten (n8n) | `Authorization: Bearer <NOTIFY_INBOUND_SECRET>` (of `x-notify-secret`) |
| `/api/beheer/meldingen` | Beheer: bestemmingen, routes, log, testbericht | admin |

Beide eerste routes kennen `?dryRun=1`: niets versturen en niets bewaren, wel de kaarten
terug. De cron draait nu via Vercel Cron (`vercel.json`, elke 10 minuten). De route weet niets
van Vercel: een andere scheduler (Azure) roept hem met hetzelfde geheim aan.

### Regels

- **Ontdubbelen:** per `dedupeKey` en bestemming één logregel. Dezelfde `version` gaat niet
  opnieuw uit. Een andere `version` wel, en dan met `changed` als titel ("Mailing verplaatst")
  als er al eerder iets bezorgd was.
- **Opnieuw proberen:** het transport probeert bij 429 of 5xx één keer direct opnieuw. Wat dan
  nog mislukt, probeert elke volgende run opnieuw, tot 3 pogingen in totaal.
- **Eerste run:** komt een route voor het eerst langs een bron (nieuwe bron, of nieuwe route in
  Beheer), dan legt de run vast wat er al lag (`Vastgelegd` in het log) zonder te versturen.
  Zo krijgt een nieuw kanaal niet in één keer alle ingeplande mailings.
- **Geheimen:** webhook-URL's staan in env vars die met `TEAMS_WEBHOOK_` beginnen; de opslag
  bewaart alleen de naam. Beheer toont of de env var gezet is, nooit de waarde.

### Opslag (Vercel Blob, privé)

PSV Tools heeft geen database; de "tabellen" zijn JSON-bestanden:

| Pad | Inhoud |
|---|---|
| `notify/config.json` | Bestemmingen (`id, naam, type, config`) en routes (`id, topicPattern, destinationId`) |
| `notify/log/<hash>.json` | Eén per melding per bestemming: `dedupeKey, version, topic, destination, status, attempts, sentAt, error`, en de melding zelf |
| `notify/retry/<hash>.json` | Merkteken zolang een melding nog een poging krijgt |
| `notify/sources/maileon.json` | Wat de Maileon-bron onthoudt (onderwerp en doelgroep per mailing) |
| `notify/sources/seeded-<bron>.json` | Welke routes hun eerste run bij die bron al hadden |

## Env vars

| Naam | Waarvoor |
|---|---|
| `CRON_SECRET` | Bestaat al; de cron |
| `NOTIFY_INBOUND_SECRET` | `/api/notify`; minimaal 32 tekens. Zonder staat de route uit |
| `TEAMS_WEBHOOK_<NAAM>` | Eén per kanaal: de URL van de Workflow |
| `PSV_TOOLS_URL` | Optioneel: het adres voor de voorbeeldlinks (anders het productiedomein) |
| `MAILEON_API_KEY*` | Bestaan al; de Maileon-bron leest elk account met een sleutel |

## Een Workflows-webhook toevoegen als bestemming

1. In Teams, in het kanaal: **…** > **Workflows** > sjabloon **"Post to a channel when a
   webhook request is received"**. Kies team en kanaal en kopieer de URL aan het eind.
2. Zet de URL in Vercel als `TEAMS_WEBHOOK_<NAAM>` (bijvoorbeeld `TEAMS_WEBHOOK_DM`), voor
   Production (en Preview als je daar wilt testen), en deploy opnieuw.
3. In Beheer > Meldingen: voeg een bestemming toe met die naam van de env var. Er moet een
   vinkje bij staan ("staat in Vercel").
4. Klik **Testbericht sturen**. Komt de kaart binnen, voeg dan een route toe, zoals
   `maileon.*` naar die bestemming.

Een chat of groepschat werkt ook: zet in de stap "Post card in a chat or channel" van de
Workflow **Post in** op **Group chat** of **Chat with Flow bot**. Met **Post as** =
**Microsoft Copilot Studio-agent** komt het bericht van een eigen agent (zoals "Maileon PSV")
in plaats van "Werkstromen"; die agent moet in Copilot Studio naar Teams gepubliceerd zijn, met
groepschats aan, en in de chat zijn toegevoegd. Bouw de Workflow zelf op (niet uit een sjabloon)
met als kaart de expressie `triggerBody()?['attachments'][0]?['content']`.

De URL is een geheim: wie hem heeft, kan in het kanaal posten. Zet hem nooit in code, Blob of
een ticket. Lekt hij, maak dan een nieuwe Workflow en vervang de env var.

## Een bron toevoegen

1. Maak `lib/notify/sources/<bron>.ts` met een `NotificationSource` (`id`, `detect()`), met de
   API als parameter zodat de test een nepversie kan geven.
2. Kies topics `<bron>.<ding>.<gebeurtenis>` en een stabiele `dedupeKey` (`<bron>:<id>`); zet
   `version` op wat een nieuwe melding moet geven (zoals een tijdstip) en eventueel `changed`.
3. Registreer de bron in `lib/notify/sources/index.ts`, alleen als zijn env vars er zijn.
4. Schrijf een test naast de bron (`<bron>.test.ts`), zoals `sources/maileon.test.ts`.
5. Deploy, draai `/api/cron/notify?dryRun=1` om de kaarten te zien, en voeg in Beheer een route toe.

Een systeem dat zelf kan posten (n8n), heeft geen bron nodig: het stuurt een `Notification` naar
`/api/notify`:

```bash
curl -X POST "https://tools.psv.nl/api/notify?dryRun=1" \
  -H "Authorization: Bearer $NOTIFY_INBOUND_SECRET" -H "Content-Type: application/json" \
  -d '{"topic":"n8n.flow.failed","source":"n8n","title":"Flow mislukt: export","dedupeKey":"n8n:export:2026-12-08","severity":"error","facts":[{"label":"Flow","value":"Export"}],"actions":[{"label":"Open n8n","url":"https://n8n.example/flow/1"}]}'
```

## De Maileon-bron

- Per account met een sleutel op twee manieren: `GET /mailings/filter/scheduletime` met
  `scheduleTime` = nu (Nederlandse tijd) en `beforeSchedulingTime=false`, en
  `GET /mailings/filter/states` met `scheduled` en `queued`. Staat bij die laatste geen
  verzendmoment in de toekomst, dan uit `GET /mailings/{id}/schedule`. Daarvan de mailings van
  type `regular` met een status uit `INGEPLANDE_STATUSSEN` en een moment in de toekomst.
- Per nieuwe of verzette mailing: `GET /mailings/{id}/contents/subject` en
  `GET /mailings/{id}/targetgroupid` + `GET /targetgroups/targetgroup/{id}`. Lukt dat niet, dan
  staat het veld niet op de kaart.
- Maileon heeft geen webhook voor inplannen (webhooks zijn er voor contactgebeurtenissen,
  zoals afmelden of bevestigen), dus de cron vraagt het na.
- **Gezien in de dry-run van 8 december 2026:** Maileon kent de statussen `scheduled`, `queued`
  en `released`; `released` is de status van actieve triggermails (die vallen af op type).
  Het onderwerp komt als `<subject>…</subject>`. Er stond toen geen reguliere mailing
  ingepland, dus **nog niet gezien**: hoe een ingeplande reguliere mailing terugkomt, het
  antwoord van `/schedule` en `/targetgroupid`, en of `scheduleTime` Nederlandse tijd is. Kijk
  bij de eerste ingeplande mailing in Beheer > Meldingen of hij in het log staat, en anders in
  `?dryRun=1` onder `diagnostics` (met een `verkenning` per account).
- De knop "Bekijk voorbeeld" gaat naar `/share/maileon/<token>`. Maileon heeft geen openbare
  link voor een mailing die nog niet uit is, dus PSV Tools haalt het voorbeeld bij elk bezoek
  live op (`POST /mailings/{id}/preview`, met een algemeen contact, dus zonder
  persoonsgegevens) en onthoudt het 2 minuten. Het token zegt welk account en welke mailing,
  is ondertekend met `SESSION_SECRET` en werkt 60 dagen. Wie de link heeft, ziet de mail
  zonder in te loggen, net als bij `/share/mail`. Wijzig je de mailing, dan toont dezelfde
  link de nieuwe versie.

## De Paid Ads-bron

- Topic `paid-ads.analyse.klaar`, bron `paid-ads` (`lib/notify/sources/paid-ads.ts`, met tests).
- Eén melding per analyse van de ochtend op `/yves/paid-ads` (de cron
  `/api/yves/paid-ads/dagelijks`): hoeveel aanbevelingen er openstaan, hoeveel er met één klik
  kunnen worden doorgevoerd, hoeveel adviezen voor opdrachtgevers, en een knop naar de
  werklijst. Een analyse met de knop op de pagina meldt niets, en een analyse ouder dan 20 uur
  ook niet.
- Alleen geregistreerd als `META_MCP_TOKEN` gezet is. Welk kanaal hem krijgt: een route voor
  `paid-ads.*` in Beheer > Meldingen. Zie `docs/ads-mcp-assistent.md`.

## De Architectuur-bron

- Topics `architectuur.koppeling.storing` en `architectuur.pakket.lek`, bron `architectuur`
  (`lib/notify/sources/architectuur.ts`, met tests).
- Ernstige lekken (kritiek of hoog) in npm-pakketten die live draaien: één melding per set
  lekken.
- Eén melding per storing van een koppeling, uit de nachtelijke controle (of **Nu controleren**
  in Beheer > Architectuur). Een controle ouder dan 26 uur meldt niets.
- Welk kanaal hem krijgt: een route voor `architectuur.*` in Beheer > Meldingen. Zie
  `docs/architectuur.md`.

## Het bot-transport (nog niet gebouwd)

Een eigen bot is nodig voor dingen die een Workflow niet kan, zoals een kaart later bijwerken,
knoppen die iets doen in PSV Tools, of berichten in persoonlijke chats. Wat ervoor nodig is:

1. **Azure Bot**: een Azure Bot-resource met een Entra-app-registratie (single tenant). App-ID
   en secret (of certificaat) als env vars in Vercel. Het messaging-endpoint wordt een nieuwe
   route in PSV Tools, bijvoorbeeld `/api/teams/messages`, die de JWT van Bot Framework controleert.
2. **Teams-app-manifest**: een app met de bot (`bots[].botId` = app-ID, scopes `team` en/of
   `personal`), via het Teams-beheercentrum uitgerold naar de kanalen die meldingen krijgen.
3. **Conversation references opslaan bij installatie**: bij `conversationUpdate`
   (`membersAdded` met de bot) de conversation reference (service-URL, tenant, conversatie-ID)
   bewaren in Blob, bijvoorbeeld `notify/bot/<sleutel>.json`. Een bestemming van type
   `bot_conversation` verwijst met `config.conversationKey` naar die sleutel.
4. **Versturen**: `lib/notify/transports/bot.ts` haalt een token op bij Entra en post de kaart
   als proactief bericht naar `{serviceUrl}/v3/conversations/{id}/activities`.

Bronnen, router, renderer en log veranderen daarvoor niet.
