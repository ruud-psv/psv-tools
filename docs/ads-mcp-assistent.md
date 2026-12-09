# Paid Ads-assistent via de MCP-server van Meta (test)

Testpagina op `/yves/paid-ads`: een chat over advertentieaccount **PSV**
(`act_1062594023819316`). De assistent kan rapporteren, **concepten**
klaarzetten (campagnes, advertentiesets en advertenties die uit staan) en
bestaande items aanpassen, maar niets live zetten. Status, budget, doelgroep
en creative wijzigen blokkeert Meta.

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

## Twee beveiligingslagen

1. **Meta** (Business Suite > Integraties > Ads MCP-server). Voor account PSV
   staan 3 van de 7 acties aan: campagnes, advertentiesets en advertenties
   maken; nieuwe items starten uit. Geblokkeerd: status bewerken, budget
   bewerken of instellen, doelgroep bewerken, creative bewerken. Meta dwingt
   dit zelf af, ook als de code iets anders probeert. Lezen kan altijd. De
   andere advertentieaccounts zijn niet aan de system user toegewezen.
2. **Allowlist** in `lib/yves/meta-mcp.ts` (`META_MCP_ALLOWED_TOOLS`). Het
   verzoek zet alle tools uit (`default_config: { enabled: false }`) en alleen
   die op de lijst aan: rapportage, het activiteitenlogboek, concepten maken
   en bestaande items aanpassen.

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
- **Bestaande items aanpassen**: `ads_update_entity`. Meta blokkeert voor dit
  account status, budget, doelgroep en creative. Wat Meta **niet** blokkeert,
  bijvoorbeeld de naam, de planning (start- en einddatum) of de
  biedstrategie, kan de assistent wél wijzigen, ook bij items die live staan.
  De instructie zegt hem alleen iets te wijzigen als de gebruiker daar
  uitdrukkelijk om vraagt, en daarna te noemen wat er was en wat het nu is;
  dat is een afspraak met het model, geen harde blokkade. Elke aanroep staat
  met e-mailadres en invoer in de logs.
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

- Een leesvraag: "Hoe presteerden de campagnes de afgelopen 7 dagen?"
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
| Allowlist, account en toolset | `lib/yves/meta-mcp.ts` (met tests) |
| Toegang (alleen admins) | `lib/access.ts` (`TEST_HREFS`, `TEST_APIS`), `lib/marnix/toegang.ts` |
| Model | `lib/modellen/config.ts` (plek `ads-mcp-test`) |
