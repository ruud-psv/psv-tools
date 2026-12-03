# Wat is er nieuw

Meldingen voor collega's over nieuwe tools en nieuwe functies in PSV Tools. Geen
technische changelog: elke melding vertelt wat je nu kunt en waarom dat handig is.

## Waar het staat

| Plek | Wat |
|---|---|
| `/dashboard` | Blok **Nieuw in Tools** onder de chat (of de toolkaarten): de 3 nieuwste meldingen. |
| `/dashboard/nieuw` | Alle meldingen per maand, met filters op soort. Voor iedereen bereikbaar. |
| Sidebar, rail onderaan | Knop **Nieuw** met het aantal meldingen dat je nog niet hebt gezien. |
| Assistent | Tool `wat_is_er_nieuw`, voor vragen als "Wat is er nieuw in Tools?". |

- **Bron:** `lib/nieuw.ts` (de lijst `NIEUW`, nieuwste bovenaan). Getest in `lib/nieuw.test.ts`.
- **Toegang:** je ziet alleen meldingen over pagina's die je mag zien. Standaard is dat de
  pagina van `href`. Met `toegang` geef je zelf de pagina's op die je allemaal moet mogen
  zien. Een melding zonder `href` en zonder `toegang` ziet iedereen.
- **Gezien:** de browser onthoudt per melding of je hem gezien hebt (`localStorage`,
  `lib/nieuw-gezien.ts`). Alles gaat op gezien als je `/dashboard/nieuw` opent, en één melding
  als je op het dashboard op **Probeer het** klikt. Vergeet de browser het, dan zie je
  hooguit een paar meldingen opnieuw als nieuw.

## Werkwijze

1. **Merkt een gebruiker iets van je wijziging?** Schrijf dan in dezelfde wijziging een
   melding in `lib/nieuw.ts`, bovenaan de lijst. Bugfixes en onderhoud krijgen geen
   melding, tenzij collega's er zelf last van hadden.
2. **Laat de tekst goedkeuren.** De ontwikkelaar schrijft de tekst en legt hem voor aan de
   opdrachtgever van de tool (bij twijfel: de product owner van PSV Tools) voordat de
   wijziging live gaat. Pas de tekst aan op hun feedback.
3. **Bundel.** Zes commits aan één feature worden één melding. Komt er later iets wezenlijks
   bij, dan volgt een nieuwe melding.
4. **Haal oude meldingen niet weg.** Het overzicht is ook een geschiedenis. Een `id` verander
   je nooit, anders ziet iedereen de melding opnieuw als nieuw.

## Schrijfregels

1. **Titel:** kort, begin met een handeling of resultaat. "Advertenties terugkijken in Paid
   Ads", niet "Video-support voor Meta toegevoegd".
2. **Tekst:** één of twee zinnen. Eerst wat je nu kunt, dan wanneer je er wat aan hebt.
3. **Spreek de lezer aan met "je"**, zoals de rest van Tools.
4. **Geen jargon.** Geen API, MCP, endpoint, blob, cron, JSON, Bunny, Replicate, bugfix of
   deploy (de test controleert dat). Noem de pagina zoals hij in het menu heet.
5. **Soort:**
   - `nieuwe-tool`: een nieuwe pagina in het menu.
   - `nieuw-in`: een nieuwe mogelijkheid in een bestaande tool (label "Nieuwe functie").
   - `verbeterd`: iets bestaands werkt beter of duidelijker.
6. **Datum:** de dag dat het live ging (JJJJ-MM-DD).

### Voorbeeld

```ts
{
  id: "2026-11-paid-ads-creatives",
  datum: "2026-11-27",
  soort: "nieuw-in",
  titel: "Advertenties terugkijken in Paid Ads",
  tekst:
    "Bij Meta-advertenties zie je nu het beeld, speel je de video af en lees je de tekst. Handig als je wilt weten welke creative het best liep.",
  href: "/dashboard/paid-ads",
},
```
