# Gebruik meten

PSV Tools telt hoe de tools worden gebruikt: paginaweergaven, unieke collega's en per tool de
handelingen die laten zien dat de tool zijn werk deed (kernacties). De cijfers staan voor
admins in **Beheer > Gebruik** (`/dashboard/beheer?tab=gebruik`).

Het is zelf gebouwd, zonder externe dienst, en alles staat in Vercel Blob. Waarom zo, en welke
alternatieven er waren: `docs/gebruik-plan.md`.

> **Meten staat standaard uit.** Er wordt niets vastgelegd voordat een admin het aanzet in
> Beheer > Gebruik. Zet het pas aan na de privacy-check (zie [Privacy](#privacy)).

## Wat er wordt gemeten

| Wat | Waar | Hoe |
|---|---|---|
| Paginaweergaven | Alle pagina's onder `/dashboard` | `components/gebruik-tracker.tsx` in `app/dashboard/layout.tsx`, bij elke wisseling van pagina. Automatisch, ook voor nieuwe tools. |
| Kernacties | Per tool, zie `KERNACTIES` in `lib/gebruik/events.ts` | `track()` in de browser of `trackServer()` in een API-route |
| Geen toegang | Een tool openen zonder toegang | `middleware.ts`, event `toegang_geweigerd` |
| Deellinks | `/share/...` bekeken | `middleware.ts`, event `deellink_bekeken`, zonder gebruiker |
| Foutmeldingen | Een pagina in het dashboard crasht | `app/dashboard/error.tsx`, event `fout_getoond` |
| Wat is er nieuw | Klik op **Probeer het** | `components/nieuw/nieuw-kaart.tsx`, event `nieuw_geklikt` met de melding |

Zoekparameters en `#` tellen niet mee, en id's in een pad worden `:id`
(`/dashboard/fotomoment/abc123` wordt `/dashboard/fotomoment/:id`), zodat filters en losse
items de cijfers niet versnipperen (`lib/gebruik/pad.ts`).

Wat er **niet** wordt bewaard: e-mailadressen, namen, IP-adressen, prompts, gegenereerde
teksten, zoektermen of andere vrije tekst.

## Een nieuwe tool meten

Paginaweergaven gaan vanzelf. Voor de kernacties:

1. **Meetplan.** Zet de tool in `KERNACTIES` in `lib/gebruik/events.ts` met één tot drie
   events die betekenen dat de tool zijn werk heeft gedaan. Gebruik een bestaand event als dat
   past (`export_gedownload`, `link_gekopieerd`, `vraag_beantwoord`, …); de tool hoort niet
   in de naam, want die komt uit het pad. Is er niets passends, voeg dan een event toe aan
   `EVENTS` met een omschrijving.
2. **Versturen.** Liefst op de server, op het moment dat het gelukt is:

   ```ts
   import { trackServer } from "@/lib/gebruik/server";

   await saveRapport(rapport);
   trackServer(req, "rapport_opgeslagen", { tool: "/dashboard/rapportage-generator" });
   return NextResponse.json({ rapport });
   ```

   Geef `tool` mee: een API-route heeft zelf geen pagina. Zonder `tool` wordt de pagina uit
   de `Referer` gehaald. `trackServer` wacht nergens op en gooit nooit een fout.

   Gebeurt de handeling alleen in de browser (kopiëren, downloaden), dan met `track()`:

   ```ts
   import { track } from "@/lib/gebruik/client";

   await navigator.clipboard.writeText(link);
   track("link_gekopieerd");
   ```

   `track()` haalt de tool uit de huidige pagina.
3. **Eigenschappen** alleen met vaste waarden uit de lijst in `EVENTS`, bijvoorbeeld
   `track("copy_gegenereerd", { soort: "mail_nl" })`. Een waarde die niet in de lijst staat,
   laat de ontvanger weg.

`lib/gebruik/events.test.ts` faalt als:

- een tool uit `lib/tools.ts` geen kernacties heeft;
- het meetplan een tool of event noemt dat niet bestaat;
- een event uit het meetplan nergens in de code wordt verstuurd (de test zoekt de naam als
  tekst in bestanden die `@/lib/gebruik/client` of `@/lib/gebruik/server` importeren);
- een eventnaam niet de afspraak volgt, of een eigenschap geen vaste waarden heeft.

De test ziet niet of een kernactie vanuit de **juiste** tool wordt verstuurd. Dat zie je in
Beheer: een tool met kernacties die in de periode nooit zijn gemeten, krijgt daar een
waarschuwing.

### Eventnamen

Object + voltooid deelwoord, Nederlands, snake_case: `link_gekopieerd`, `export_gedownload`,
`vraag_beantwoord`. Een naam verander je niet meer als hij live is, anders breekt de reeks.

## Hoe het werkt

```
Browser                                  Server                                   Vercel Blob (gebruik/)
──────────────────────────────────────────────────────────────────────────────────────────────────────
GebruikTracker: pagina_bekeken ─┐
track("link_gekopieerd") ───────┤ elke 10 s, en bij
                                │ wegklikken (sendBeacon) ─► POST /api/gebruik ──► ruw/<dag>/<uur>/<id>.json
API-route: trackServer(...) ── after() ──────────────────────────────────────────► idem
middleware: toegang_geweigerd, deellink_bekeken ── waitUntil ────────────────────► idem

Elk kwartier: /api/cron/gebruik ── telt uren op ────────────────────────────────► uur/<dag>/<uur>-<n>.json
                                 ── telt dagen op ────────────────────────────────► dag/<dag>.json
                                 ── werkt het register bij ───────────────────────► gebruikers.json
                                 ── ruimt om 04:00 op (ruw en uur > 30 dagen)
Beheer > Gebruik ──► /api/beheer/gebruik?periode=30 ── leest dag/ en gebruikers.json
```

| Bestand | Wat |
|---|---|
| `lib/gebruik/events.ts` | Het meetplan: events, eigenschappen, kernacties per tool |
| `lib/gebruik/client.ts` | `track()`: buffer, versturen per 10 seconden en bij wegklikken |
| `lib/gebruik/server.ts` | `trackServer()` voor API-routes, `legVast()` voor de middleware |
| `lib/gebruik/vastleggen.ts` | Controleert de events en schrijft ze weg |
| `lib/gebruik/pseudoniem.ts` | De code per collega |
| `lib/gebruik/pad.ts` | Pad opschonen en de tool bij een pad zoeken |
| `lib/gebruik/optellen.ts` | Events optellen tot totalen, totalen samenvoegen |
| `lib/gebruik/bijwerken.ts` | De cron: uren, dagen, register, opruimen |
| `lib/gebruik/rapport.ts` | Van dagtotalen naar de cijfers in Beheer |
| `lib/gebruik/lezen.ts` | Dagtotalen lezen voor het rapport |
| `lib/gebruik/instellingen.ts` | Aan/uit en admins meetellen |
| `lib/gebruik/store.ts` | Opslag in Blob, en in het geheugen voor de tests |
| `components/gebruik-beheer.tsx` | Het tabblad in Beheer |

### Opslag

Alles staat als privé JSON in Vercel Blob, onder `gebruik/` in productie en onder
`gebruik-test/` in previews en lokaal (`VERCEL_ENV`). Testen raakt de echte cijfers dus niet,
en in een preview staat meten apart aan of uit.

| Pad | Wat | Bewaard |
|---|---|---|
| `instellingen.json` | Meten aan of uit, admins meetellen, wie het wanneer wijzigde | Altijd |
| `ruw/<dag>/<uur>/<tijd>-<id>.json` | Eén bestand per verstuurde batch, zodat schrijvers elkaar nooit in de weg zitten | 30 dagen |
| `uur/<dag>/<uur>-<n>.json` | Optelling van een uur uit `n` ruwe bestanden | 30 dagen |
| `dag/<dag>.json` | Optelling van een dag: per tool weergaven, paden, events, eigenschappen, unieke codes en de verdeling over de uren | 25 maanden |
| `gebruikers.json` | Per code de eerste en laatste dag, en per tool de eerste dag (voor nieuw, terugkerend en terugkomen) | Tot 25 maanden na de laatste dag |
| `status.json` | Wanneer er voor het laatst is bijgewerkt, en wat | Altijd |

Dagen en uren zijn in Nederlandse tijd (Europe/Amsterdam).

### Optellen

`/api/cron/gebruik` draait elk kwartier (`vercel.json`) en kijkt de laatste drie dagen na.
Een uur wordt opnieuw opgeteld als het aantal ruwe bestanden niet meer klopt met de `n` in de
naam van het uurbestand. Opnieuw draaien geeft dus altijd hetzelfde, en een gemiste run wordt
vanzelf ingehaald. Daarna worden de dagen met een gewijzigd uur opnieuw opgebouwd.

Handmatig, als admin of met `CRON_SECRET`:

- **Nu bijwerken** in Beheer > Gebruik doet hetzelfde als de cron.
- `?terug=10` kijkt verder terug (maximaal 30 dagen, want ouder is de ruwe data weg).
- `?opruimen=1` ruimt meteen op in plaats van om 04:00.

De cron staat ook in Beheer > Crons ("Gebruik optellen").

## Beheer > Gebruik

- **Meten**: de schakelaar aan/uit (vraagt bij aanzetten om een bevestiging) en
  **Admins tellen mee** (standaard uit, zodat bouwen en testen de cijfers niet scheeftrekken).
  Admins worden overgeslagen op het moment van meten: aanzetten telt niet met terugwerkende
  kracht.
- **Nog geen cijfers**: zolang er nog niets is opgeteld, staat er alleen uitleg in plaats van
  lege grafieken.
- **Periode**: 7, 30 of 90 dagen, steeds vergeleken met de periode ervoor.
- **KPI's**: actieve collega's, gemiddeld per dag, paginaweergaven, kernacties, nieuwe
  collega's.
- **Grafieken**: actieve collega's en weergaven per dag, en de verdeling over de uren.
- **Tabel per tool** (sorteerbaar, met CSV-export): weergaven met het verschil met de vorige
  periode, collega's, kernacties, nieuwe collega's en laatst gebruikt. Openklappen toont nieuw
  en terugkerend, de events met hun eigenschappen en de meest bekeken pagina's. Overzicht,
  Beheer en deellinks staan er alleen in met het vinkje eronder. Tools zonder gebruik in 90
  dagen krijgen een label zodra er 90 dagen is gemeten; een waarschuwing betekent dat een
  kernactie van de tool in de periode nooit is gemeten.
- **Signalen**: geweigerde toegang per tool, foutmeldingen, bekeken deellinks en klikken op
  meldingen in Wat is er nieuw.
- **Komen collega's terug?**: van wie PSV Tools in de laatste 180 dagen voor het eerst
  gebruikte, welk deel in week 1, 4 en 12 daarna terugkwam.

Het tabblad leest hooguit 180 dagen aan dagbestanden.

## Privacy

- **Geen overzicht per persoon.** Beheer toont alleen totalen per tool en per periode. Er is
  geen scherm, export of route die laat zien wat één collega deed.
- **Een code in plaats van een naam.** Om unieke en terugkerende collega's te tellen wordt een
  collega een code van 16 tekens: HMAC-SHA256 van het e-mailadres met een geheim. Het blijft
  een pseudoniem, geen anonieme data: wie het geheim én de lijst e-mailadressen heeft, kan het
  terugrekenen. De app doet dat nergens.
- **Geen vrije tekst** in events, alleen vaste waarden uit het meetplan.
- **Deellinks** worden geteld zonder code, cookie of IP-adres.
- **Bewaartermijn**: ruwe events en uren 30 dagen, dagtotalen 25 maanden.
- Er komen geen nieuwe cookies bij; meten gebruikt het bestaande sessiecookie.

### Vóór het aanzetten

Bespreek met de privacy officer of FG (zie hoofdstuk 4 van `docs/gebruik-plan.md`):

1. Instemming of melding bij de OR (art. 27 lid 1 sub l WOR: systemen die *geschikt* zijn
   voor controle op gedrag of prestaties).
2. Kleine aantallen afschermen? Bij één of twee gebruikers van een tool is te raden wie het
   is. Dat is nog niet gebouwd.
3. Een opt-out? Nog niet gebouwd.
4. De uitleg voor collega's: in het privacyreglement en/of als tekst in PSV Tools.

## Omgevingsvariabelen

| Variabele | Nodig | Wat |
|---|---|---|
| `GEBRUIK_SECRET` | Nee | Geheim voor de code per collega. Zonder deze variabele wordt er een afgeleid van `SESSION_SECRET`. Vervang je het geheim, dan krijgt iedereen een nieuwe code en tellen nieuwe en terugkerende collega's vanaf dan opnieuw. |
| `BLOB_READ_WRITE_TOKEN` | Ja | Bestaat al: opslag. |
| `CRON_SECRET` | Ja | Bestaat al: de cron. |

## Tests

`lib/gebruik/*.test.ts` draait mee met `npm test`, zonder Blob (geheugenopslag):
het meetplan (`events.test.ts`), paden (`pad.test.ts`), vastleggen met aan/uit en admins
(`vastleggen.test.ts`), optellen en opnieuw optellen (`bijwerken.test.ts`) en het rapport
(`rapport.test.ts`).
