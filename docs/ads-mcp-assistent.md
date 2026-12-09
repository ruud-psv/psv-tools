# Paid Ads-assistent via de MCP-server van Meta (test)

Testpagina op `/yves/paid-ads`: een chat over advertentieaccount **PSV**
(`act_1062594023819316`). De assistent kan rapporteren en **concepten**
klaarzetten (campagnes, advertentiesets en advertenties die uit staan), maar
niets live zetten of wijzigen.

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
   die op de lijst aan. Alleen tools voor rapportage, het activiteitenlogboek
   en concepten maken.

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

## De allowlist vullen

1. Open `/yves/paid-ads`. Onder **Tools bij Meta** staan alle tools die de
   server nu aanbiedt, met wat Meta erover zegt (leest, schrijft, of niets).
   Lukt dat, dan neemt Meta het token van de system user aan.
2. Zet de namen voor rapportage, het activiteitenlogboek en concepten maken in
   `META_MCP_ALLOWED_TOOLS`. Een naam die Meta niet kent, geeft bij de API
   alleen een waarschuwing; de pagina toont zo'n naam apart.

Zolang de lijst leeg is, geeft de chat een melding en roept hij de API niet aan.

## Testen

- Een leesvraag: "Hoe presteerden de campagnes de afgelopen 7 dagen?"
- Een concept laten klaarzetten, en in Ads Manager controleren dat het uit staat.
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
- Later eventueel: `defer_loading` als Meta veel tools heeft.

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
