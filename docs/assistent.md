# Assistent

De assistent (`/dashboard/assistent`) is één chat over de databronnen van PSV Tools heen. Het
model krijgt de vraag en een lijst tools, en haalt zelf op wat het nodig heeft. De assistent
leest alleen: er wordt niets aangemaakt of gewijzigd.

## Hoe het werkt

| Onderdeel | Bestand |
|---|---|
| De tools (per databron) | `lib/assistent/tools.ts` |
| De tools van MCP-servers (aan te zetten in Beheer > MCP Servers) | `lib/mcp/assistent.ts` |
| Rechten en controle van de invoer | `lib/assistent/toegang.ts` |
| De chat-route (model, tool-rondes, stream) | `app/api/assistent/chat/route.ts` |
| Gesprekken per collega (Vercel Blob, map `assistent-gesprekken/`) | `lib/assistent/gesprekken.ts` |
| De pagina | `components/assistent-chat.tsx` |

1. De browser stuurt de vragen en antwoorden van het gesprek naar `/api/assistent/chat`.
2. De route bepaalt welke tools de collega krijgt en geeft die mee aan het model
   (`claude-opus-5-5`, effort gemiddeld: op laag verkende het model te weinig).
3. Vraagt het model om een tool, dan voert de server hem uit en geeft de tekst terug. Dat herhaalt
   zich tot er een antwoord is, met een maximum van 12 rondes per vraag.
4. Het antwoord komt binnen terwijl het model schrijft. Onder het antwoord staan de pagina's
   waar de data vandaan komt.

De tools gebruiken dezelfde functies als de pagina's zelf, dus een antwoord gaat over dezelfde
cijfers als het dashboard. Data uit een eerdere vraag wordt niet bewaard: bij een vervolgvraag
haalt het model opnieuw op wat het nodig heeft.

## Werkwijze

De instructies staan in `INSTRUCTIES` in de chat-route. Twee onderdelen zijn er na het testen bij
gekomen:

- **Eerst verkennen, dan concluderen.** Het model zoekt eerst uit wat er bedoeld wordt en wat er
  is, en haalt daarna de cijfers op. Een open keuze (zoals de periode) vult het zelf in en noemt
  het. Het vraagt alleen terug als het na het zoeken nog niet weet wat er bedoeld wordt, als er
  meerdere kandidaten zijn, of als een verkeerde keuze het antwoord misleidend maakt.
- **Een campagne zoeken.** Breed en in alle bronnen: namen in Meta Ads (thema en DMID-nummer), en
  in Google Analytics de campagnenaam, pagina's en FANstore-producten. Een DMID-nummer dat het
  ergens vindt, gebruikt het om verder te zoeken. Aanleiding: "de Coen Dillen-campagne" werd eerst
  alleen op campagnenamen gezocht en dus niet gevonden, terwijl de pagina's en producten er wel
  waren.

## Gesprekken inklappen

Op een groot scherm klap je de lijst met gesprekken in met het icoon naast **Nieuw gesprek**. Er
blijft links een smalle strook over; ga je daar met de muis op staan, dan schuift de lijst eroverheen
om te wisselen of een nieuw gesprek te beginnen, en hij verdwijnt weer als je weggaat. Ingeklapt
krijgt het stuk naast de chat meer ruimte (62% in plaats van 46%), zodat slides beter te lezen zijn.
Of de lijst is ingeklapt, onthoudt de browser.

## Titel van een gesprek

Bovenaan de chat en in de lijst met gesprekken staat een titel over waar het gesprek over gaat,
zoals in Claude: "Ticketverkoop PSV - Go Ahead Eagles" in plaats van de eerste vraag afgekapt. Een
klein model (`claude-haiku-5-5`, `lib/assistent/titel.ts`) maakt hem bij de eerste vraag, tegelijk
met het antwoord, dus er komt geen wachttijd bij. Tot hij er is, staat de eerste vraag bovenaan.
De titel wordt één keer gemaakt; oudere gesprekken krijgen er een bij de eerstvolgende vraag.

## Stukken

Vraag je om een rapport, een one-pager, een slide deck of iets om te delen, of klik je onder het
gesprek op **rapport** of **slide deck**, dan maakt de assistent een stuk bij het gesprek, naast de
chat. Je schaaft het bij via de chat (ook de vorm: "maak de grafiek groter") en deelt het met een
link of met collega's op naam. Alle stukken, en wat collega's met je deelden, staan onder
**Assistent > Mijn documenten**. Zie `docs/stukken.md`.

## Zoekstappen

Onder elk antwoord staat een uitklapbaar blok **Zoekstappen**: elke tool-aanroep met het label, de
invoer (site, periode, filters, zoekwoorden) en of het lukte, met de foutmelding als het misging.
Zo is te zien wat de assistent heeft opgezocht als een antwoord niet klopt. De stappen worden bij
het gesprek bewaard (`stappen` in `lib/kennisbank-gesprekken.ts`), zonder de uitkomsten. Het
serverlog noemt bij een MCP-aanroep ook de invoer.

## Spraak

Je kunt een vraag inspreken en een antwoord laten voorlezen. Beide gaan via Replicate, met
dezelfde `REPLICATE_API_TOKEN` als Kleurplaat Creator en Groepsfoto Creator; zonder token staan de
knoppen niet in beeld.

- **Inspreken:** de microfoonknop naast het invoerveld. Klik om te beginnen, klik nog eens om te
  stoppen (na 1 minuut stopt hij vanzelf). De browser zet de opname om naar WAV
  (16 kHz mono), omdat het model vastliep op de webm-opnames van Chrome. `/api/assistent/spraak` stuurt de opname als data-url
  mee (een url uit de bestandsopslag van Replicate kon het model niet ophalen) en laat `openai/gpt-4o-transcribe` er Nederlandse tekst van maken. De tekst komt in het
  invoerveld, zodat je hem kunt nakijken voor je hem verstuurt. Een lijst met PSV-namen
  (Philips Stadion, FANstore, DMID, ...) helpt het model ze goed te spellen.
- **Voorlezen:** de knop **Voorlezen** onder een antwoord. Het antwoord gaat zonder opmaak
  (vet, links, opsommingstekens, tabellen) in stukken naar `/api/assistent/voorlezen`, die er met
  `minimax/speech-02-turbo` een stem van maakt (`language_boost: "Dutch"`). Het eerste stuk is
  kort, zodat je snel iets hoort; het volgende stuk wordt opgehaald terwijl het vorige speelt. Een
  nieuwe vraag, een ander gesprek of nog een klik stopt het voorlezen.
- **Privacy:** PSV Tools bewaart opnames en voorgelezen tekst niet. Ze gaan wel naar Replicate (en
  via Replicate naar OpenAI en MiniMax).
- **Let op:** OpenAI stopt op 26 februari 2027 met `gpt-4o-transcribe`. Zet vóór die datum
  `REPLICATE_TRANSCRIBE_MODEL` op de opvolger (`gpt-transcribe`), zodra die op Replicate staat.
- **Code:** `lib/replicate/spraak.ts` (de aanroepen), `lib/replicate/client.ts`
  (`voorspelEnWacht`), `lib/assistent/spraak.ts` (opmaak weghalen en knippen,
  getest), `components/assistent-spraak.tsx` (de knoppen).

| Variabele | Waar | Wat |
|---|---|---|
| `REPLICATE_API_TOKEN` | Vercel | Staat er al. Zonder token staan inspreken en voorlezen uit. |
| `REPLICATE_TRANSCRIBE_MODEL` | Vercel | Optioneel, standaard `openai/gpt-4o-transcribe`. |
| `REPLICATE_TTS_MODEL` | Vercel | Optioneel, standaard `minimax/speech-02-turbo`. Nieuwere versies: `minimax/speech-2.6-turbo`, `-hd` voor een betere stem. |
| `REPLICATE_TTS_VOICE` | Vercel | Optioneel, standaard `Wise_Woman`. Elke `voice_id` uit de stemmenlijst van MiniMax, of een eigen gekloonde stem. |

## Rechten

Elke tool hoort bij een pagina. De wachtlijst en het seizoensoverzicht vallen onder de rechten van
Ticketing Stadion, zoals in het menu; de bron onder het antwoord linkt wel naar hun eigen pagina
(`href` naast `page`). Een test (`lib/assistent/tools.test.ts`) bewaakt dat elke tool aan een
pagina uit het gebruikersbeheer hangt. Wie een pagina niet mag zien (Beheer > Gebruikers), krijgt de tools
van die pagina niet, ook niet als het model erom vraagt. De pagina Assistent zelf staat bij de beta
tools: wie het niveau "Alles" heeft ziet hem niet, en bij "Specifieke pagina's" is hij per
gebruiker aan of uit te zetten.

## Tools

| Tool | Pagina | Wat hij geeft |
|---|---|---|
| `ticketing_stadion_overzicht` | Ticketing Stadion | Komende thuiswedstrijden: bezetting, tempo, vergelijking |
| `ticketing_stadion_wedstrijd` | Ticketing Stadion | Eén wedstrijd: per vak, vrije groepjes, verkoop per dag |
| `ticketing_stadion_seizoen` | Ticketing Stadion (bron: Seizoensoverzicht) | Alle thuiswedstrijden van een seizoen: losse verkoop, resale, seizoenkaarten en vrijkaarten |
| `wachtlijst` | Ticketing Stadion (bron: Wachtlijst) | Omvang, verloop per maand en dag, wachttijd, leeftijd en postcode; alleen aantallen |
| `ticketing_herdgang_wedstrijden` | Ticketing Herdgang | Komende wedstrijden op De Herdgang |
| `ticketing_herdgang_bezetting` | Ticketing Herdgang | Bezetting per vak van één wedstrijd |
| `kennisbank_onderwerpen` | Kennisbank | Inhoudsopgave van de kennisbank |
| `kennisbank_pagina` | Kennisbank | De volledige tekst van één pagina |
| `fandesk_tickets` | FANdesk | Aantallen, indeling, thema's en samenvattingen over een periode |
| `database_campagnes` | Database (tabblad Campagnes) | Per campagne aanmeldingen, unieke personen, nieuwe SSO-records, bestaand en onbekend, met een ontdubbeld totaal; alleen aantallen |

De ticketing-tools lezen wat de crons hebben klaargezet; er gaat geen verzoek naar Ringside.

### Database: nieuwe records per campagne

`database_campagnes` geeft de cijfers van Database > Campagnes. De cijfers per campagne zijn de
uitkomsten die de pagina zelf opslaat (`loadCampaignOverview` in `lib/database/service.ts`, die
ook `GET /api/database/campaigns` gebruikt); de tekst staat in `lib/database/context.ts`.

- **Nieuw:** het SSO-account is aangemaakt op of na de startdatum van de campagne, ook na de
  einddatum. Dezelfde regel als de pagina (`isNewRecord` in `lib/database/analysis.ts`).
- **Zoeken:** op titel en bestandsnaam, zoals bij de Playable-campagnes (hoofdletters, spaties
  en leestekens tellen niet). Meerdere termen met komma's ertussen, zodat het totaal over al die
  campagnes in één aanroep kan.
- **Periode (`van`, `tot`):** de dag van de eerste deelname, standaard het lopende seizoen vanaf
  1 juli. Valt een campagne er helemaal in, dan zijn de cijfers die van de pagina. Valt hij er
  deels in, dan telt alleen het deel binnen de periode (uit de deelnames per dag) en staat het
  campagnetotaal erbij; het aantal aanmeldingen (met herhaalde deelnames) is per dag niet bekend.
- **Totaal:** één persoon kan bij meerdere campagnes als nieuw tellen. Bij twee of meer campagnes
  telt de tool daarom ook de unieke personen en de unieke nieuwe personen
  (`countAcrossCampaigns`). Dat leest de deelnemerslijsten en de SSO-bron, dus het is zwaarder
  dan de opgeslagen uitkomsten. Lukt het niet, dan staat er dat de som te hoog kan zijn.
- **DMID en Playable-id:** de pagina heeft er geen veld voor. De tool haalt een DMID
  (`DMIDjj-nnnnn`) uit de titel of de bestandsnaam, en een Playable-id alleen als er "Playable"
  voor staat. Anders staat er "–".

## Een bron toevoegen

Zet in `lib/assistent/tools.ts` een tool bij en neem hem op in `ASSISTENT_TOOLS`:

- `page`: de pagina waar de data bij hoort. Dit bepaalt wie de tool krijgt.
- `description`: wat de tool geeft en wanneer het model hem moet gebruiken. Het model kiest op
  basis van deze tekst.
- `velden`: de invoer, met een `pattern` voor alles wat een id of datum is.
- `run`: geeft tekst terug, zo compact als de vraag toelaat. Hergebruik de functie die de pagina
  zelf gebruikt.

Een bron die een MCP-server heeft, kan ook zonder code: voeg de server toe in Beheer > MCP
Servers en zet de tools aan. Zie `docs/beheer.md`.

## Tools van MCP-servers

Naast de eigen tools krijgt de assistent de tools van MCP-servers die een admin in Beheer heeft
aangezet. Ze heten `mcp_<server>_<tool>` en horen bij de pagina die bij de server is gekozen; wie
die pagina niet mag zien, krijgt ze niet. Alleen tools die lezen kunnen aan.

- Er wordt pas verbinding gemaakt als het model een MCP-tool aanroept, en na de vraag worden de
  verbindingen gesloten.
- Het model krijgt de beschrijving en het schema zoals een admin ze heeft goedgekeurd.
- Geeft de server een fout (bijvoorbeeld een ongeldig veld), dan ziet het model die melding en kan
  het de aanroep aanpassen. Is de server onbereikbaar, dan meldt het model dat de bron nu niet
  bereikbaar is.
- Onder het antwoord staat de pagina van de server als bron.

Google Analytics komt zo in de assistent: via de MCP-server die PSV Tools zelf host
(`/api/mcp/google-analytics`). Aanzetten staat in `docs/beheer.md`.

Nog niet aangesloten: DM Performance, Paid Ads, Web Verkeer, FANstore, Landingspagina's, UTM
Builder, Mail Builder, Rapportages, Database (Bron en Overzicht; Campagnes wel), Aangrenzende
stoelen en Contact Filter Import.
Schrijfacties (iets aanmaken of wijzigen) zijn bewust uitgesteld.
