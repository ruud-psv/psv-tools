# Gebruik meten in PSV Tools — plan

> Status: **gebouwd** (fase 1 en 2 samen, en de retentie uit fase 3). Hoe het nu werkt en hoe
> je een nieuwe tool meet: `docs/gebruik.md`. Besloten: zelf bouwen, opslag in Blob, alleen
> totalen en geen overzicht per persoon, alleen zichtbaar voor admins in Beheer en geen
> melding in Wat is er nieuw. Fase 0 (OR en privacy officer) is niet nodig zolang de cijfers
> niet persoonlijk worden (besluit Ruud, december 2026). Meten staat uit tot een admin het
> aanzet in Beheer > Gebruik.
>
> Anders dan hieronder: meten werkt in elke omgeving, maar previews en lokaal schrijven naar
> een eigen map (`gebruik-test/`); zoekparameters tellen nooit mee; de optelling draait elk
> kwartier in plaats van elk uur. "Kernacties" zijn vervallen: Beheer telt alles wat iemand in
> een tool doet als actie en laat per tool in gewone taal zien wat er gebeurde (zie
> `lib/gebruik/events.ts`).

## 1. Wat we willen weten

Een meetplan begint bij de vragen, niet bij de events. PSV Tools moet deze zes vragen kunnen
beantwoorden:

| # | Vraag | Waarmee |
|---|---|---|
| 1 | Welke tools worden gebruikt, door hoeveel collega's en hoe vaak? | Paginaweergaven en unieke gebruikers per tool, per dag, week en maand |
| 2 | Komen mensen terug na de eerste keer? | Nieuwe en terugkerende gebruikers per tool, retentie na week 1, 4 en 12 |
| 3 | Doet een tool wat hij moet doen? | Kernacties per tool (copy gemaakt, link gekopieerd, rapport gedeeld) ten opzichte van het aantal keer dat de tool is geopend |
| 4 | Waar lopen mensen vast? | Foutmeldingen per tool en pogingen om een tool te openen zonder toegang |
| 5 | Wordt iets nieuws opgepikt? | Klikken op meldingen in Wat is er nieuw en het gebruik van een tool in de weken na de lancering |
| 6 | Welke tools kunnen weg? | Tools zonder gebruik in de laatste 90 dagen |

Wat we **niet** willen weten: wat één collega op een dag heeft gedaan. Zie hoofdstuk 4.

## 2. Wat er nu is

- Next.js 15 (App Router) op Vercel, inloggen via SAML (Entra). De sessie kent alleen
  `email` en `name`.
- **Geen database.** Alles staat als JSON in Vercel Blob; Postgres is bewust verwijderd
  (`lib/db.ts`).
- Er wordt nog niets gemeten: geen GA, Vercel Analytics, PostHog of Sentry, en er is geen
  cookiebanner. `@google-analytics/data` leest alleen de publieke sites (Web Verkeer).
- `lib/tools.ts` is het register van alle tools en `pageForPath()` in `lib/access.ts` koppelt
  elk pad aan een tool. Een paginaweergave kan dus altijd aan een tool worden gekoppeld.
- Beheer heeft tabbladen (`components/beheer-tabs.tsx`). `/api/beheer/*` is al alleen voor
  admins, in de middleware én per route met `requireAdmin`.
- Recharts staat erin; `components/web-verkeer-dashboard.tsx` heeft KPI-kaarten, een trend en
  een toptabel die we kunnen hergebruiken.
- Bruikbare patronen: één blob per regel zodat schrijvers elkaar niet in de weg zitten
  (`lib/notify/store.ts`), een geheugenopslag voor tests, en crons in `vercel.json`.

## 3. Wat er te kiezen is (onderzoek)

| Route | Sterk | Zwak voor PSV Tools |
|---|---|---|
| **Kant-en-klare webanalytics** (Vercel Web Analytics, Plausible, Umami Cloud) | Paginaweergaven zonder werk, privacyvriendelijk, geen cookies | Gemaakt voor publieke sites: ze tellen bezoekers, niet collega's per tool. Vercel kent geen ingelogde gebruiker en gaf op Pro volgens de documentatie uit 2024 maar twee eigenschappen per event. De cijfers staan buiten Beheer. |
| **Productanalytics als dienst** (PostHog Cloud EU) | Zeer compleet: funnels, retentie, session replay. Eerste miljoen events per maand gratis, data in Frankfurt, verwerkersovereenkomst op elk plan | Gegevens over medewerkers gaan naar een derde partij. Het meeste gebruiken we niet, en session replay is juist het gevoeligste onderdeel. Om het in Beheer te tonen moeten we hun API bevragen: een tweede plek om te kijken. |
| **Zelf hosten** (Umami, Plausible CE, PostHog) | Data blijft bij ons | Vraagt een eigen server en database naast Vercel. PostHog zelf hosten is zwaar (ClickHouse, Kafka, ongeveer 16 GB RAM) en wordt boven ongeveer 300.000 events per maand afgeraden. |
| **Zelf bouwen in PSV Tools** | Past bij hoe PSV Tools werkt (eigen MCP-servers, eigen meldingenlaag, opslag in Blob, tabbladen in Beheer). Geen derde partij, geen extra cookies, volledige controle over wat er wel en niet wordt bewaard. Bij het lage volume van een interne tool is het eenvoudig. | We bouwen het dashboard zelf. Funnels en session replay zitten er niet standaard in, maar die hebben we niet nodig. |

**Advies: zelf bouwen in PSV Tools.** Alles loopt via één functie `track()`. Willen we later
toch naar PostHog, dan sturen we vanuit die ene functie ook daarheen, zonder dat er in de tools
iets verandert.

### Opslag

| Optie | Voor | Tegen |
|---|---|---|
| **Vercel Blob** (wat er al is) | Geen nieuwe leverancier. Volgt de keuze om zonder database te werken. Kosten naar schatting hooguit enkele euro's per maand. | Geen vrije zoekvragen: elke uitsplitsing bouwen we zelf in de optelling. |
| Postgres (Neon via Vercel) | Met SQL is elke vraag achteraf te stellen. Gratis tot 1 GB. | Haalt terug wat bewust is verwijderd, plus een nieuwe koppeling en beheer. |
| Redis (Upstash) | Tellers en unieke bezoekers (HyperLogLog) zonder gedoe, gratis tot 500.000 commando's per maand | Goed voor tellers, slecht voor iets anders. Nieuwe leverancier. |

**Advies: Blob.** Bij tientallen gebruikers is dat ruim genoeg. Het enige wat we missen zijn
vrije zoekvragen, en die vangen we op door de optelling ruim op te zetten (zie 5.3).

> De prijzen in de bronnen spreken elkaar tegen (Vercel Blob: 2.000 of 10.000 schrijfacties
> inbegrepen, daarna ongeveer $5 per miljoen). Controleer het in het Vercel-dashboard.

## 4. Privacy: dit bepaalt het ontwerp

Wie een tool gebruikt is een **persoonsgegeven** (AVG), ook als het een gehashte code is. In
Nederland heeft de ondernemingsraad bovendien **instemmingsrecht** bij voorzieningen die
"gericht zijn op – of **geschikt** zijn voor – waarneming van of controle op aanwezigheid,
gedrag of prestaties" van medewerkers (art. 27 lid 1 sub l WOR). Dat ze ervoor geschikt zijn,
is al genoeg; de bedoeling doet er niet toe. Een overzicht "wat deed Jan vandaag in PSV Tools"
valt daar vrijwel zeker onder.

Daarom dit ontwerp:

- **Geen overzicht per persoon in Beheer.** Alleen totalen per tool, per dag of per periode.
- **Geen e-mailadres of naam in de events.** Een gebruiker wordt een code:
  HMAC-SHA256 van het e-mailadres met een eigen geheim (`GEBRUIK_SECRET`), ingekort tot 16
  tekens. Daarmee tellen we unieke en terugkerende gebruikers. Het blijft een pseudoniem en
  geen anonieme data: wie het geheim en de lijst e-mailadressen heeft, kan het terugrekenen.
  De app toont het nooit.
- **Geen vrije tekst** in events: geen prompts, geen gegenereerde copy, geen zoektermen. Alleen
  vaste waarden uit een lijst (zie 5.4).
- **Bewaartermijn**: losse events 30 dagen (om opnieuw te kunnen optellen), dagtotalen 25
  maanden (om een jaar met het vorige te kunnen vergelijken).
- **Deellinks** (`/share/...`) worden geteld zonder code, cookie of IP-adres: alleen "deellink
  van soort X bekeken". Zo is er voor externe bezoekers geen toestemming nodig.
- **Transparant**: collega's krijgen te horen dat het gebruik van tools wordt geteld, waarom
  en wat er niet wordt bewaard.

**Fase 0, vóór de livegang:** dit voorleggen aan de privacy officer of FG van PSV. Bespreek
daarbij:

1. Is een gesprek met de OR nodig, of is het met dit ontwerp alleen een melding?
2. Moeten tools met heel weinig gebruikers afgeschermd worden? Bij één gebruiker weet iedereen
   wie het is. Mogelijke regel: onder 3 unieke gebruikers tonen we "minder dan 3".
3. Moet er een opt-out komen?
4. Waar zetten we de uitleg voor collega's: in het privacyreglement voor medewerkers, en/of als
   korte tekst in PSV Tools?

Dit is geen juridisch advies. Een van de bronnen zegt dat continue monitoring vooraf met de AP
moet worden besproken; dat heb ik niet bij de AP zelf kunnen controleren.

## 5. Hoe het werkt

```
Browser                                Server (Vercel)                       Vercel Blob
─────────────────────────────────────────────────────────────────────────────────────────────
GebruikTracker (dashboard-layout)
  pagina gewisseld ─┐
track("link_gekopieerd") ─┤ per 10 s, en bij
                          │ wegklikken (sendBeacon) ─► POST /api/gebruik ─────► gebruik/ruw/<dag>/<uur>/<id>.json
                                                       (sessie, zod, code,
                                                        tool via pageForPath)
API-route: trackServer("rapport_gedeeld") ── after() ──────────────────────────► idem
middleware: "geen toegang" ──── waitUntil ─────────────────────────────────────► idem

Cron /api/cron/gebruik (elk uur) ── telt het afgelopen uur op ───────────────► gebruik/uur/<dag>-<uu>.json
                                 ── telt een afgesloten dag op ───────────────► gebruik/dag/<dag>.json
                                 ── ruimt ruwe events > 30 dagen op
Beheer > Gebruik ──► GET /api/beheer/gebruik?periode=30 ── leest dag- en uurbestanden
```

### 5.1 Meten in de browser

- Een client-component `GebruikTracker` in `app/dashboard/layout.tsx` stuurt bij elke
  wisseling van `usePathname()` een `pagina_bekeken`. Zoekparameters gaan niet mee, behalve een
  vaste lijst (zoals `?tab=` in Beheer), zodat filters de cijfers niet opblazen.
- Waarom niet in de middleware: die ziet ook prefetch- en RSC-verzoeken, en een pagina uit de
  routercache van Next helemaal niet. Telt de browser, dan klopt het met wat iemand echt opent.
- `track(naam, eigenschappen)` zet events in een buffer. Die wordt elke 10 seconden verstuurd,
  en met `navigator.sendBeacon` als het tabblad verborgen wordt. Het sessiecookie gaat
  automatisch mee.
- Alleen in productie (`VERCEL_ENV=production`), zodat previews en lokaal testen niet meetellen.

### 5.2 Meten op de server

- `trackServer(req, naam, eigenschappen)` voor kernacties die al via een API-route lopen
  (genereren, exporteren, delen). Dat is betrouwbaarder dan de browser en kan niet worden
  nagebootst. Opslaan gebeurt met `after()`, dus de gebruiker wacht er niet op.
- In de middleware: `toegang_geweigerd` met de tool, bij een poging een tool te openen zonder
  toegang. Dat laat zien naar welke tools vraag is.

### 5.3 Opslag en optellen

- **Ruw**: één blob per verstuurde batch, onder het uur waarin hij binnenkwam (zoals
  `notify/log/`). Schrijvers zitten elkaar zo nooit in de weg.
- **Uurtotaal**: de cron telt elk afgesloten uur op uit de ruwe bestanden van dat uur. Dat is
  een pure functie (alleen de ruwe data erin), dus opnieuw draaien geeft hetzelfde resultaat:
  er hoeft niet bijgehouden te worden wat al verwerkt is. Hij haalt ook gemiste uren van de
  laatste 48 uur in.
- **Dagtotaal**: per tool de weergaven, per event en per eigenschapswaarde de aantallen, de
  codes van unieke gebruikers (nodig om weken en maanden zonder dubbeltellingen op te tellen)
  en de verdeling over de uren.
- **Eerste keer gezien** (`gebruik/gebruikers.json`): per code en per tool de eerste datum.
  Nodig voor nieuwe gebruikers en retentie.
- Een `GebruikStore`-interface met een Blob- en een geheugenversie, net als
  `lib/notify/store.ts`, zodat alle optellogica zonder Blob te testen is.

### 5.4 Eventnamen en het meetplan in code

Afspraken uit de praktijk (Segment, Amplitude, Mixpanel): **object + actie**, één schrijfwijze,
waarden in eigenschappen en nooit in de naam, en alles op één plek vastleggen.

- Namen in het Nederlands, snake_case, object + voltooid deelwoord: `pagina_bekeken`,
  `copy_gegenereerd`, `link_gekopieerd`, `rapport_gedeeld`, `export_gedownload`,
  `vraag_gesteld`.
- De **tool zit niet in de naam** maar wordt automatisch meegestuurd. Zo is
  `export_gedownload` over alle tools te vergelijken.
- **`lib/gebruik/events.ts` is het meetplan**: elk event met een omschrijving, de toegestane
  eigenschappen (hooguit 5) en per eigenschap de toegestane waarden. TypeScript vangt
  tikfouten af, `/api/gebruik` weigert onbekende events, en Beheer toont de omschrijving bij
  elk cijfer. Een test controleert dat er geen vrije-tekstvelden tussen zitten.

### 5.5 Het tabblad Beheer > Gebruik

- **Periode**: 7, 30 of 90 dagen, met de vorige periode ernaast.
- **KPI's**: actieve collega's (dag, week, maand), paginaweergaven, kernacties en nieuwe
  gebruikers.
- **Trend**: actieve gebruikers per dag.
- **Tabel per tool** (sorteerbaar met `useTableSort`): weergaven, unieke gebruikers,
  kernacties, verschil met de vorige periode en laatst gebruikt. Tools zonder gebruik in 90
  dagen worden gemarkeerd.
- **Per tool openklappen**: subpagina's, events en de waarden van hun eigenschappen.
- **Signalen**: geweigerde toegang per tool, klikken op meldingen in Wat is er nieuw, en
  foutmeldingen.
- Een schakelaar "admins meetellen" (standaard uit), zodat bouwen en testen de cijfers niet
  scheeftrekt.
- CSV-export van de tabel.

## 6. Fasering

### Fase 0 — besluiten en privacy-check

De open beslissingen hieronder, en de check bij de privacy officer of FG (hoofdstuk 4). Pas
daarna gaat er iets live dat meet.

### Fase 1 — fundament en paginaweergaven

- `lib/gebruik/`: `events.ts`, `pseudoniem.ts`, `store.ts`, `optellen.ts`, `server.ts`
  (`trackServer`) en `client.ts` (`track`, buffer, sendBeacon), elk met tests.
- `components/gebruik-tracker.tsx` in `app/dashboard/layout.tsx`.
- `app/api/gebruik/route.ts` (ontvangen), `app/api/cron/gebruik/route.ts` (optellen en
  opruimen), `app/api/beheer/gebruik/route.ts` (data voor het tabblad).
- `components/gebruik-beheer.tsx`, het tabblad in `beheer-tabs.tsx` en
  `app/dashboard/beheer/page.tsx`, een cron in `vercel.json`, en `docs/gebruik.md` plus een
  stuk in `docs/beheer.md`.
- `toegang_geweigerd` in de middleware en een teller op de deellinks.
- Een melding in `lib/nieuw.ts` met `toegang: ["/dashboard/beheer"]`. De tekst leg ik eerst
  voor.

Daarna eerst **twee weken laten lopen**. Dan weten we welke tools het meest worden gebruikt, en
daar beginnen we fase 2 mee.

### Fase 2 — kernacties per tool

Per tool één tot drie events die betekenen dat de tool zijn werk heeft gedaan, waar mogelijk
op de server. Eerste voorstel, op te schonen met de cijfers uit fase 1:

| Tool | Kernacties |
|---|---|
| Copy Generator | `copy_gegenereerd`, `copy_gekopieerd` |
| UTM Builder | `link_gemaakt`, `link_gekopieerd` |
| Rapportage-generator | `rapport_gemaakt`, `rapport_gedeeld` |
| Kennisbank | `vraag_gesteld`, `antwoord_beoordeeld` (nuttig ja/nee) |
| Assistent | `vraag_gesteld` (met het soort tool dat werd gebruikt, geen inhoud) |
| Dashboards (Paid Ads, Ticketing, DM Performance, Web Verkeer, …) | `periode_gewijzigd`, `export_gedownload`, `deellink_gemaakt` |
| Kleurplaat, Groepsfoto, Fotomoment | `beeld_gegenereerd`, `beeld_gedownload` |
| Huisstijl-checker | `controle_uitgevoerd` |

Algemeen, voor alle tools: `nieuw_geklikt` (melding in Wat is er nieuw) en `fout_getoond`
(via een `error.tsx` in het dashboard).

### Fase 3 — verdieping (naar behoefte)

- Retentie per tool in cohorten (week 1, 4 en 12 na het eerste gebruik).
- Laadtijden per tool met `useReportWebVitals`.
- Een wekelijks overzicht in Teams via de bestaande meldingenlaag (`docs/meldingen.md`).
- Een tool voor de assistent ("hoe vaak werd de UTM Builder vorige maand gebruikt?"),
  alleen voor admins.

## 7. Open beslissingen

| # | Beslissing | Advies |
|---|---|---|
| 1 | Zelf bouwen of PostHog Cloud EU? | Zelf bouwen |
| 2 | Inzicht per persoon in Beheer? | Nee, alleen totalen. Per persoon vraagt vrijwel zeker instemming van de OR. |
| 3 | Opslag: Blob of een database? | Blob |
| 4 | Admins standaard meetellen? | Nee, met een schakelaar |
| 5 | Bewaartermijn | Ruwe events 30 dagen, dagtotalen 25 maanden |
| 6 | Naam van het tabblad | "Gebruik" |

## Bronnen

Een deel van de bronnen kwam alleen via zoekresultaten binnen; de pagina's zelf konden vanuit
de bouwomgeving niet worden geopend. Prijzen en limieten spreken elkaar soms tegen; controleer
ze voor een besluit.

- Vergelijking PostHog, Plausible en Umami: [dev.to](https://dev.to/_6638a39c349d7e9c85ee20/best-privacy-first-analytics-tools-2026-posthog-vs-plausible-vs-umami-vs-mixpanel-8l5), [elest.io](https://blog.elest.io/umami-vs-posthog-which-self-hosted-analytics-in-2026/), [OpenPanel](https://openpanel.dev/articles/self-hosted-product-analytics)
- PostHog Cloud EU en prijzen: [posthog.com/eu](https://posthog.com/eu), [posthog.com/pricing](https://posthog.com/pricing)
- Vercel Web Analytics: [custom events](https://vercel.com/docs/analytics/custom-events), [limieten en prijzen](https://vercel.com/docs/analytics/limits-and-pricing)
- Vercel Blob: [gebruik en prijzen](https://vercel.com/docs/vercel-blob/usage-and-pricing)
- Neon: [Free plan](https://neon.com/docs/introduction/free-plan); Upstash: [prijzen](https://upstash.com/pricing/redis)
- Paginaweergaven in Next.js: [Next.js analytics](https://nextjs.org/docs/app/guides/analytics), [Amplitude](https://amplitude.com/build/nextjs-web-analytics)
- Eventnamen en meetplan: [Segment](https://www.twilio.com/docs/segment/protocols/tracking-plan/best-practices), [Amplitude](https://amplitude.com/blog/analytics-tracking-practices), [Mixpanel](https://docs.mixpanel.com/guides/guides-by-use-case/build-a-tracking-strategy), [Avo](https://avo.app/docs/data-design/naming-conventions)
- Wat je meet bij interne tools: [CIO](https://www.cio.com/article/4232656/youre-measuring-ai-adoption-you-should-be-measuring-ai-abandonment.html), [Retool](https://docs.retool.com/org-users/guides/monitoring/usage-analytics), [Square](https://developer.squareup.com/blog/how-to-measure-the-value-of-internal-tools/)
- Pseudoniemen: [Matomo](https://matomo.org/faq/reports/user-id-privacy-considerations), [ENISA](https://www.enisa.europa.eu/sites/default/files/publications/WP2018%20O.2.2.5%20-%20Recomendations%20on%20shaping%20technology%20according%20to%20GDPR%20provisions%20-%20Part%201.pdf)
- Medewerkers, AVG en OR: [Rendement](https://www.rendement.nl/or-en-digitale-veiligheid/nieuws/ap-ondersteunt-or-in-rol-bewaking-privacy.html), [Dirkzwager](https://www.dirkzwager.nl/kennis/artikelen/instemmingsrecht-van-de-or-volgens-het-or-privacyboekje-van-de-ap), [AAFF](https://www.aaff.nl/artikelen/monitoring-van-werknemers-wat-mag-wel-en-wat-mag-niet), [Salaris van Morgen](https://www.salarisvanmorgen.nl/2021/04/30/personeelsvolgsysteem-en-privacy-werknemers/)
