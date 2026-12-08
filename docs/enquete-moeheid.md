# Enquêtemoeheid (test)

Testpagina op `/marnix/enquete-moeheid`. De vraag: neemt de click rate af naarmate
iemand meer enquête- of onderzoeksmails van ons krijgt? De analyse vergelijkt
dezelfde persoon met zichzelf, per mailing gecorrigeerd. Een gewone vergelijking
tussen mensen werkt hier niet. Wie veel enquêtes krijgt, is vaak een betrokkener
contact, en wie afhaakt meldt zich af. Daardoor lijkt de click rate juist te
stijgen (zie tabel A).

De pagina staat bewust niet in het menu. Alles onder `/marnix` (en `/api/marnix`)
is alleen voor admins: zie `TEST_HREF` en `TEST_API` in `lib/access.ts`. Elke
API-route controleert dat nog een keer (`alleenAdmins`).

## Gebruik

1. **Mailings zoeken en nalopen.** Vul startdatum, einddatum (leeg = tot nu) en
   trefwoorden in en klik op **Zoek mailings**. PSV Tools zoekt op de naam van alle
   verstuurde mailings en, via Maileon, op het onderwerp. Hoofdletters en accenten
   maken niet uit (`enquete` vindt ook "Enquête"). Loop de lijst na en vink valse
   treffers uit. Vooral `onderzoek` levert er veel op. Je keuzes worden meteen
   bewaard en blijven staan als je opnieuw zoekt.
2. **Data ophalen.** Klik op **Start ophalen**. Een achtergrondjob haalt per
   mailing de ontvangers, unieke clickers en afmeldingen op, en daarna alle
   afmeldingen sinds de startdatum. De pagina mag dicht: de job loopt door in losse
   runs van een paar minuten en gaat verder waar hij was. **Stop** stopt na de
   lopende pagina's. **Hervat** gaat verder, en mailings die al klaar zijn worden
   niet opnieuw opgehaald. Vink je later een mailing aan, dan haalt **Ophalen
   bijwerken** alleen die op.
3. **Analyse.** Kies het cohort-minimum (standaard 3), het hoogste volgnummer in de
   tabellen (standaard 10, daarboven samengevoegd als 10+) en of afmelders meedoen
   (standaard niet). Klik op **Analyseer**. Je krijgt de dekking, de uitkomst
   (model 2), twee grafieken en de tabellen A, B, B2, C (regressie) en D. Elke tabel
   kun je als CSV downloaden in het Excel-NL-formaat (`;`, decimale komma, UTF-8 met
   BOM).

Onderaan staat een **API-proef**: per endpoint één verzoek voor een mailing, met
alleen de structuur van het antwoord. Waarden zijn vervangen door ‹getal›,
‹e-mail›, ‹datum/tijd› of ‹tekst›. Gebruik dit om te controleren of de XML van
het PSV-account overeenkomt met wat de parsers verwachten.

### Dekking en tracking-contacten

Maileon geeft een click soms zonder contact-ID, bijvoorbeeld bij contacten zonder
tracking-toestemming. Ligt de verhouding "CTR identificeerbaar / CTR totaal" onder
0,8, dan wordt de dekking rood. De uitkomst geldt dan alleen voor de contacten die
wel individueel getrackt worden. Upload in dat geval een CSV met een kolom
`contact_id` (bijvoorbeeld een export van de DOI+-contacten). De analyse gaat
daarna alleen over die contacten. Het bestand wordt in de browser gelezen; naar de
server gaan alleen de ID's.

## Instellen

| Env var | Waarvoor |
|---|---|
| `MAILEON_API_KEY_ENQUETE` | Maileon-sleutel met alleen GET-rechten op Mailings en Reports. Valt terug op `MAILEON_API_KEY` als hij ontbreekt. |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob, voor de zoekresultaten, de jobstatus, de ruwe data en het resultaat. Staat er al. |
| `CRON_SECRET` | Laat de runs van de job elkaar aanroepen (zie `lib/ringside/chain.ts`). Staat er al. |

De sleutel staat alleen in de `Authorization`-header van verzoeken vanaf de server.
Hij komt niet in de browser, in logs of in antwoorden. De pagina laat alleen zien
*welke* env var gebruikt wordt.

## Hoe het werkt

Code in `lib/enquete-moeheid/`, routes in `app/api/marnix/enquete-moeheid/`,
UI in `components/marnix/enquete-moeheid/`.

- **`maileon.ts`.** De client: `https://api.maileon.com/1.0`, pagina's van 1000.
  Bij 429 en 5xx wacht hij `max(2^poging s, Retry-After)`, hooguit 7 pogingen, en
  stopt hij netjes als het wachten voorbij het einde van de run zou gaan.
- **`zoeken.ts`.** Stap 1. Haalt de verstuurde mailings op
  (`/mailings/filter/states`, met `/mailings/filter/scheduletime` als terugval),
  zoekt op onderwerp via `/mailings/filter/subject` en telt de ontvangers per
  mailing (`/reports/recipients/count`).
- **`ophalen.ts`.** Stap 2, de job. Per mailing drie stromen: ontvangers,
  unieke clickers (`exclude_anonymous_clicks=true`) en afmeldingen. Daarna nog
  twee tellingen voor de dekking, en tot slot alle afmeldingen sinds de
  startdatum. De job bewaart na elk deel van 50 pagina's zijn cursor, dus een
  afgebroken run kost hooguit dat deel. Een lease voorkomt dat twee runs tegelijk
  lopen. Geeft een run 6 minuten geen teken van leven, dan toont de pagina hem als
  vastgelopen en kun je hem hervatten.
- **`codering.ts`.** Opslag per mailing: gesorteerde contact-ID's als delta's,
  verzendtijden in seconden, gzip. Ongeveer 400.000 contacten passen ruim.
- **`analyse.ts`.** Stap 3, een port van `cmd_analyze` uit de referentie-
  implementatie. Lineair kansmodel. Model 1 met mailing-vaste effecten, model 2
  met contact- én mailing-vaste effecten (alternerende projecties, tolerantie
  1e-8). Standaardfouten geclusterd per contact. De restvariantie van het
  volgnummer na demeanen moet boven 2% liggen, anders zegt model 2 niets.
  Getest tegen de uitkomsten van de Python-versie op synthetische data
  (`analyse.test.ts`, fixture `fixtures/synthetisch-seed1.json.gz`): model 2 komt
  uit op −2,27 pp, model 1 op −0,21 pp, restvariantie 10,2%.
- **`export.ts`.** De CSV-exports, alleen aggregaten.

## Privacy

- E-mailadressen worden niet gelezen. De parser pakt per rij alleen het
  contact-ID en de tijd; de rest van het antwoord wordt meteen weggegooid.
- Naar de browser gaan alleen aggregaten: tabellen, grafiekdata, de
  regressie-uitkomst en de dekking. Nooit contact-ID's. De exports bevatten ook
  alleen aggregaten.
- Ruwe data (contact-ID's per mailing) staat privé in Vercel Blob onder
  `enquete-moeheid/ruw/`, hooguit 30 dagen. Wie de pagina daarna opent, ruimt hem
  op. **Wis ruwe data** doet het meteen. Zoekresultaten en het laatste resultaat
  (alleen aggregaten) blijven staan.

## Open vragen

- Is individuele click-tracking beperkt tot DOI+? Zo ja: kan er een export van die
  contact-ID's komen voor de upload?
- Moeten trigger- en automation-mailings standaard meedoen? Nu staat elke treffer
  standaard aan en beslis je per mailing.
- Moet de trefwoordenlijst langer (`vragenlijst`, `survey`, `jouw mening`)?
- Later: alleen clicks op de enquêtelink tellen, en botclicks eruit filteren.
- De XML-structuur is gebouwd op de Maileon-documentatie en nog niet tegen het
  PSV-account getest. Draai eerst de API-proef op een enquêtemailing.
