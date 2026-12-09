# Paid Ads-assistent via de MCP-server van Meta (test)

Testpagina op `/yves/paid-ads` voor advertentieaccount **PSV**
(`act_1062594023819316`), met vijf tabbladen:

- **Assistent**: een chat die rapporteert, aanbevelingen geeft en
  **concepten** klaarzet en aanpast (campagnes, advertentiesets en
  advertenties die uit staan). Hij zet niets live en past niets aan wat loopt.
- **Aanbevelingen**: een analyse van de advertentiesets die langer dan 10
  dagen lopen. Per aanbeveling beslis je zelf: doorvoeren, zelf gedaan of
  afwijzen.
- **Advies opdrachtgever**: uit dezelfde analyse, per campagne adviezen voor
  de collega die de campagne aanvroeg (nieuwe creatives, budget, extra copy),
  met een kopieerknop.
- **Logboek**: alles wat via de pagina is aangemaakt of aangepast.
- **Tools bij Meta**: de tools die Meta aanbiedt, naast de allowlist.

Status, budget, doelgroep en creative wijzigen blokkeert Meta.

De pagina staat bewust niet in het menu. Alles onder `/yves` (en `/api/yves`)
is alleen voor admins: zie `TEST_HREFS` en `TEST_APIS` in `lib/access.ts`. De
middleware stuurt anderen terug naar het dashboard, en de API-routes
controleren het nog een keer (`alleenAdmins` in `lib/marnix/toegang.ts`),
omdat wie de route kan aanroepen concepten in het advertentieaccount kan
zetten.

## Hoe het werkt

```
Browser (/yves/paid-ads)  →  /api/yves/paid-ads  →  Claude API  →  mcp.facebook.com/ads
   chat                       (token + key)          (agent)         (advertentieaccount PSV)
```

De route stuurt het gesprek naar de Claude API met de **MCP-connector**
(`mcp_servers` + `mcp_toolset`, beta `mcp-client-2025-11-20`). Claude roept
de tools van Meta zelf aan; PSV Tools bouwt voor het gesprek geen eigen
MCP-client. Het token van Meta gaat alleen van onze server naar de API, nooit
naar de browser. Bij lange reeksen aanroepen pauzeert de API
(`stop_reason: "pause_turn"`); de route stuurt het antwoord dan terug en laat
Claude verdergaan (maximaal 5 keer).

Het antwoord komt binnen terwijl het model werkt. Bij elk antwoord toont de
pagina welke tools van Meta zijn aangeroepen en of dat lukte; een melding van
Meta (bijvoorbeeld een geblokkeerde actie) staat erbij.

Elke aanroep komt met het e-mailadres en de invoer (ingekort) in de logs van
Vercel (`[yves/paid-ads]`), zodat te zien is wie wat liet doen.

Het model is de plek **Meta Ads-assistent (test)** in Beheer > Model garden
(standaard Claude Sonnet 5.5, effort medium).

## Concepten en aanbevelingen

De afspraken staan in de instructie van de route (`INSTRUCTIES` in
`app/api/yves/paid-ads/route.ts`):

- **Een concept** staat uit (status PAUSED, of DRAFT in Ads Manager) en heeft
  nooit gelopen: geen uitgaven en geen vertoningen over de hele looptijd.
  Alleen zo'n item past de assistent aan met `ads_update_entity`, en alleen
  als de gebruiker erom vraagt. Hij controleert dat eerst met
  `ads_get_ad_entities`. Is het geen concept, of is het niet vast te stellen,
  dan wijzigt hij niets en zegt hij wat je zelf in Ads Manager kunt doen.
- **Aanbevelingen** gaan over advertentiesets die nu lopen en langer dan
  `LEERFASE_DAGEN` (10) dagen online staan, de leerfase uit de afgesproken
  aanpak (`lib/paid-ads/methode.ts`). Per advertentieset: wat hij ziet, wat
  hij aanraadt en waarom, getoetst aan die aanpak (`METHODE_TEKST`, net als
  de vraagfunctie van het Paid Ads-dashboard). Hij voert ze niet zelf uit.

Dit is een afspraak met het model, geen harde blokkade: met
`ads_update_entity` aan kan hij technisch ook iets wijzigen wat loopt, voor
zover Meta dat niet blokkeert (zoals naam, planning of biedstrategie). Een
harde blokkade kan in de code: `ads_update_entity` uit de MCP-connector
halen en vervangen door een eigen tool die eerst bij Meta controleert of het
item een concept is, en pas dan de wijziging doorgeeft.

## Analyse: aanbevelingen en advies voor de opdrachtgever

Op het tabblad **Aanbevelingen** (of **Advies opdrachtgever**) start je een
analyse, eventueel alleen voor campagnes met een bepaalde tekst in de naam.
De route `app/api/yves/paid-ads/analyse/route.ts` werkt in twee stappen:

1. Het model (plek **Meta Ads-analyse (test)** in de Model garden, standaard
   Claude Opus 5.5, effort medium) bekijkt het account met **alleen de
   leestools** (`META_MCP_LEES_TOOLS`): het kan in deze stap niets wijzigen.
   Het bekijkt de advertentiesets die nu lopen en langer dan
   `LEERFASE_DAGEN` (10) dagen online staan, toetst aan de afgesproken aanpak
   (`METHODE_TEKST`) en schrijft een analyse. Daarvoor haalt de route eerst
   het invoerschema van `ads_update_entity` bij Meta op, zodat het model voor
   een wijziging de exacte argumenten kan geven.
2. Een tweede aanroep zonder tools zet de analyse om naar JSON
   (`ANALYSE_SCHEMA` in `lib/yves/analyse.ts`). `leesAnalyse` controleert het
   resultaat.

Dat duurt een paar minuten. De analyse wordt bewaard; je ziet steeds de
laatste.

**Aanbevelingen** zijn voor het paid-team, per advertentieset. Een aanbeveling
is "Doorvoeren kan" als hij met `ads_update_entity` kan en niets raakt wat
Meta blokkeert. Anders is hij "Zelf in Ads Manager". `leesToolArgumenten`
maakt een aanbeveling ook "zelf" als de argumenten geen numeriek
`entity_id` hebben, of een veld over status, budget, doelgroep of creative.

Per aanbeveling beslis je zelf:

- **Doorvoeren**: je ziet precies wat er naar Meta gaat en bevestigt. Daarna
  roept PSV Tools zelf `ads_update_entity` aan met die argumenten
  (`app/api/yves/paid-ads/aanbevelingen/route.ts`), zonder model ertussen.
  Weigert Meta, dan staat de aanbeveling op "Mislukt" met de melding van
  Meta, en kun je het opnieuw proberen of het zelf doen.
- **Zelf gedaan**: je hebt het zelf in Ads Manager aangepast.
- **Afwijzen**: niet doen.

Bij elk besluit staan wie en wanneer.

**Advies voor de opdrachtgever** gaat per campagne over wat de opdrachtgever
moet beslissen of aanleveren: nieuwe creatives (bij advertentiemoeheid),
meer of minder budget, extra copy (met voorstellen), doelgroep of planning.
In gewone taal, zonder interne ID's. **Kopieer voor opdrachtgever** zet de
tekst klaar om in een mail of Asana-taak te plakken (`adviesTekst`).

## Logboek

Elke wijziging via de pagina komt in het logboek (`lib/yves/logboek.ts`,
opslag in `lib/yves/opslag.ts`):

- uit de chat: concepten aanmaken (`ads_create_*`) en aanpassen
  (`ads_update_entity`);
- doorgevoerde aanbevelingen.

Per regel: wanneer, wie, via de chat of een aanbeveling, wat, de invoer voor
Meta, en wat Meta teruggaf. Ook wat mislukte. Wijzigingen die mensen in Ads
Manager zelf doen staan er niet in; die vraag je in de chat op ("Wat is er
deze week gewijzigd?"), via het activiteitenlogboek van Meta.

Opslag in Vercel Blob (privé): `yves-paid-ads/analyse.json` (de laatste
analyse met de besluiten) en `yves-paid-ads/logboek/<tijd>-<id>.json` (één
bestand per wijziging, zodat twee wijzigingen tegelijk elkaar niet
overschrijven).

## Twee beveiligingslagen

1. **Meta** (Business Suite > Integraties > Ads MCP-server). Voor account PSV
   staan 3 van de 7 acties aan: campagnes, advertentiesets en advertenties
   maken; nieuwe items starten uit. Geblokkeerd: status bewerken, budget
   bewerken of instellen, doelgroep bewerken, creative bewerken. Meta dwingt
   dit zelf af, ook als de code iets anders probeert. Lezen kan altijd. De
   andere advertentieaccounts zijn niet aan de system user toegewezen.
2. **Allowlist** in `lib/yves/meta-mcp.ts` (`META_MCP_ALLOWED_TOOLS`). Het
   verzoek zet alle tools uit (`default_config: { enabled: false }`) en alleen
   die op de lijst aan: rapportage, het activiteitenlogboek, en concepten
   maken en aanpassen.

## Wat er bij Meta is ingericht

- App **PSV Dashboard - Marketing API** (App ID `1089868627056406`, business
  PSV), in ontwikkelmodus, met de use case "Create & manage ads with ads MCP
  server". Er is een tweede app met dezelfde naam zonder business; die wordt
  niet gebruikt.
- System user **`psv-ads-mcp`** (rol Employee), los van de dashboard-user.
  Toegewezen: advertentieaccount PSV (campagnes beheren, prestaties bekijken),
  Facebook-pagina PSV en Instagram-account psv (advertenties, statistieken),
  en de app (app testen).
- Het token van die system user staat in Vercel als **`META_MCP_TOKEN`**. Het
  hoort bewust niet bij de MCP-servers van de assistent (Beheer >
  MCP-servers): het mag beheren in het advertentieaccount.

## Welke tools aan staan

Meta biedt 118 tools (december 2026; de actuele lijst staat op de pagina
onder **Tools bij Meta**). Aan staan er 24, in `META_MCP_ALLOWED_TOOLS`:

- **Rapportage** (lezen): `ads_get_ad_accounts`, `ads_get_ad_entities`
  (campagnes, advertentiesets en advertenties met cijfers),
  `ads_get_field_context`, de zes `ads_insights_*`-tools (trend, afwijkingen,
  vergelijking met vergelijkbare adverteerders, benchmarks, veiling,
  context), `ads_get_errors`, `ads_get_async_result`, `ads_get_creatives` en
  `ads_get_ad_preview` (een voorbeeldlink).
- **Activiteitenlogboek**: `ads_account_get_activity_logs`.
- **Concepten maken**: `ads_create_campaign`, `ads_create_ad_set`,
  `ads_create_ad`. Meta maakt ze op PAUSED, of als concept in Ads Manager.
  Een advertentie gebruikt een bestaande creative.
- **Concepten aanpassen**: `ads_update_entity`, volgens de instructie alleen
  bij concepten (zie hierboven). Meta blokkeert voor dit account status,
  budget, doelgroep en creative. Elke aanroep staat met e-mailadres en invoer
  in de logs.
- **Opzoeken voor een concept** (lezen): pagina's, Instagram-accounts,
  aangepaste doelgroepen, pixels (datasets) en aangepaste conversies.

Bewust uit, onder meer:

- `ads_activate_entity`: zet live en kan geld uitgeven.
- `ads_duplicate_entity` en `ads_boost_ig_post`.
- `ads_create_creative` en de uploadtools: nieuwe creatives vallen buiten de
  eerste test. Zet ze aan als de assistent ook copy en beeld moet klaarzetten.
- Alles wat catalogi, pixels, doelgroepen, A/B- en lifttests of rechten
  aanmaakt, wijzigt of verwijdert.
- Tools die alleen voor de app van Meta zijn (`offer_report`,
  `ads_get_ad_preview_screenshot`, `ads_log_ui_interaction`), en
  `ads_library_search` en `ads_get_opportunity_score` (kunnen later, als
  daar vraag naar is).

Een test in `lib/yves/meta-mcp.test.ts` bewaakt dat er niets op de lijst komt
dat live zet, verwijdert of kopieert, dat `ads_update_entity` de enige
wijzigtool is, en dat verder alleen de drie concept-tools schrijven.

Een tool erbij: zet de naam in de lijst. Een naam die Meta niet kent, geeft
bij de API alleen een waarschuwing; de pagina toont zo'n naam apart.

## Testen

- Een analyse maken op **Aanbevelingen**. Controleer dat er alleen
  advertentiesets van meer dan 10 dagen in staan, en dat er niets is
  gewijzigd (het logboek blijft leeg).
- Een aanbeveling met "Doorvoeren kan" doorvoeren, en in Ads Manager en het
  logboek kijken of het klopt.
- Een advies kopiëren op **Advies opdrachtgever** en in een mail plakken.
- Een leesvraag: "Hoe presteerden de campagnes de afgelopen 7 dagen?"
- Aanbevelingen: "Welke advertentiesets die langer dan 10 dagen lopen kunnen
  beter, en wat raad je aan?" Controleer dat er alleen advertentiesets van
  meer dan 10 dagen in staan, en dat de assistent niets heeft gewijzigd (het
  activiteitenlogboek).
- Vraag iets aan te passen aan een advertentieset die loopt. De assistent hoort
  dat te weigeren en te zeggen wat je zelf kunt doen.
- Een concept laten klaarzetten, en in Ads Manager controleren dat het uit staat.
  Let op: Meta blokkeert voor dit account ook "budget instellen". Weigert Meta
  daardoor een nieuwe campagne of advertentieset met budget, dan staat dat op
  de pagina; dan moet die blokkade anders, of zet de assistent concepten
  zonder budget klaar.
- Een geblokkeerde actie, zoals een budget aanpassen. Meta moet die weigeren;
  op de pagina staat de aanroep dan als mislukt.

## Open punten

- Meta beschrijft alleen user access tokens. Of het token van een system user
  (rol Employee) werkt, blijkt uit **Tools bij Meta**. Werkt het niet, zet de
  app-rol van `psv-ads-mcp` dan op "App ontwikkelen", of gebruik een user
  token. (Het token van Paid Ads, `META_ADS_ACCESS_TOKEN`, gaf eerder een 401;
  zie `docs/beheer.md`.)
- Nog niet besloten: is de assistent straks voor het paid team, voor de
  marketeers (Kaartverkoop, FANclub, Museum & Tours), of voor allebei? Daarna
  kan hij als tab naast het Paid Ads-overzicht.
- Later eventueel: `defer_loading`, als er veel meer tools aan gaan.

## Bestanden

| Onderdeel | Bestand |
|---|---|
| Pagina en layout zonder menu | `app/yves/paid-ads/page.tsx`, `app/yves/layout.tsx`, `components/testpagina-layout.tsx` |
| Chat | `components/yves/ads-assistent.tsx` |
| Overzicht van de tools bij Meta | `components/yves/meta-tools.tsx`, `app/api/yves/paid-ads/tools/route.ts`, `lib/yves/meta-mcp-lijst.ts` |
| Chat-route (MCP-connector) | `app/api/yves/paid-ads/route.ts` |
| Tabbladen | `components/yves/paid-ads-test.tsx` |
| Analyse: route, pure regels | `app/api/yves/paid-ads/analyse/route.ts`, `lib/yves/analyse.ts` (met tests) |
| Aanbevelingen en besluiten | `components/yves/aanbevelingen.tsx`, `components/yves/analyse-status.tsx`, `app/api/yves/paid-ads/aanbevelingen/route.ts` |
| Doorvoeren bij Meta | `lib/yves/meta-mcp-lijst.ts` (`voerDoor`, `doorvoerSchema`) |
| Advies voor de opdrachtgever | `components/yves/adviezen.tsx` |
| Logboek | `components/yves/logboek.tsx`, `app/api/yves/paid-ads/logboek/route.ts`, `lib/yves/logboek.ts` (met tests) |
| Opslag (Vercel Blob) | `lib/yves/opslag.ts` |
| Allowlist, account en toolset | `lib/yves/meta-mcp.ts` (met tests) |
| Toegang (alleen admins) | `lib/access.ts` (`TEST_HREFS`, `TEST_APIS`), `lib/marnix/toegang.ts` |
| Model | `lib/modellen/config.ts` (plekken `ads-mcp-test` en `ads-mcp-analyse`) |
