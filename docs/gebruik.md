# Gebruik meten

PSV Tools telt hoe de tools worden gebruikt: paginaweergaven, unieke collega's en per tool wat
er gebeurt (acties: copy gegenereerd, export gedownload, vraag beantwoord, …). Het doel is zien
waar we op moeten doorontwikkelen en wat meer aandacht nodig heeft. De cijfers staan **alleen
voor admins** in **Beheer > Gebruik** (`/dashboard/beheer?tab=gebruik`); er is geen melding in
Wat is er nieuw.

Het is zelf gebouwd, zonder externe dienst, en alles staat in Vercel Blob. Waarom zo, en welke
alternatieven er waren: `docs/gebruik-plan.md`.

> **Meten staat standaard uit.** Er wordt niets vastgelegd voordat een admin het aanzet in
> Beheer > Gebruik.

Daarnaast telt PSV Tools het **modelgebruik**: per plek uit de Model garden de prompts, de tokens
en welk model antwoordde. Dat staat onder **Beheer > Gebruik > Modelgebruik** en telt altijd,
want er zit geen collega in. Zie [Modelgebruik](#modelgebruik).

## Wat er wordt gemeten

| Wat | Waar | Hoe |
|---|---|---|
| Paginaweergaven | Alle pagina's onder `/dashboard` | `components/gebruik-tracker.tsx` in `app/dashboard/layout.tsx`, bij elke wisseling van pagina. Automatisch, ook voor nieuwe tools. |
| Acties | Per tool, zie `EVENTS_PER_TOOL` in `lib/gebruik/events.ts` | `track()` in de browser of `trackServer()` in een API-route |
| Geen toegang | Een tool openen zonder toegang | `middleware.ts`, event `toegang_geweigerd` |
| Deellinks | `/share/...` bekeken | `middleware.ts`, event `deellink_bekeken`, zonder gebruiker |
| Foutmeldingen | Een pagina in het dashboard crasht | `app/dashboard/error.tsx`, event `fout_getoond` |
| Wat is er nieuw | Klik op **Probeer het** | `components/nieuw/nieuw-kaart.tsx`, event `nieuw_geklikt` met de melding |

Zoekparameters en `#` tellen niet mee, en id's in een pad worden `:id`
(`/dashboard/fotomoment/abc123` wordt `/dashboard/fotomoment/:id`), zodat filters en losse
items de cijfers niet versnipperen (`lib/gebruik/pad.ts`).

Wat er **niet** wordt bewaard: e-mailadressen, namen, IP-adressen, prompts, gegenereerde
teksten, zoektermen of andere vrije tekst. Dat geldt ook voor het modelgebruik: daar wordt een
prompt alleen geteld, met de plek, het model en de tokens.

## Een nieuwe tool meten

Paginaweergaven gaan vanzelf. Voor de acties:

1. **Meetplan.** Zet de tool in `EVENTS_PER_TOOL` in `lib/gebruik/events.ts` met de events die
   hij verstuurt: wat iemand in de tool maakt, genereert, downloadt, kopieert of deelt. Gebruik
   een bestaand event als dat past (`export_gedownload`, `link_gekopieerd`,
   `vraag_beantwoord`, …); de tool hoort niet in de naam, want die komt uit het pad. Is er
   niets passends, voeg dan een event toe aan `EVENTS` met een `label` in gewone taal (dat ziet
   Beheer, zoals "copy gegenereerd") en een omschrijving.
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
   `track("copy_gegenereerd", { soort: "mail_nl" })`, met `namen` voor Beheer
   ("PSV-mailing"). Een waarde die niet in de lijst staat, laat de ontvanger weg.

Beheer telt elk event dat een tool verstuurt als actie, ook als het (nog) niet in
`EVENTS_PER_TOOL` staat. Alleen paginaweergaven en de signalen (geen toegang, foutmeldingen,
deellinks, Wat is er nieuw) tellen niet als actie.

`lib/gebruik/events.test.ts` faalt als:

- een tool uit `lib/tools.ts` geen events heeft;
- het meetplan een tool of event noemt dat niet bestaat;
- een event uit het meetplan nergens in de code wordt verstuurd (de test zoekt de naam als
  tekst in bestanden die `@/lib/gebruik/client` of `@/lib/gebruik/server` importeren);
- een event geen label heeft, een eventnaam niet de afspraak volgt, of een eigenschap geen
  vaste waarden heeft.

De test ziet niet of een event vanuit de **juiste** tool wordt verstuurd. Dat zie je in Beheer:
bij een opengeklapte tool staat welke van zijn events in de periode niet zijn gebeurd.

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
| `lib/gebruik/events.ts` | Het meetplan: events met labels, eigenschappen, events per tool |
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
- **KPI's**: actieve collega's, gemiddeld per dag, paginaweergaven, acties, nieuwe
  collega's.
- **Grafieken**: actieve collega's en weergaven per dag, en de verdeling over de uren.
- **Tabel per tool** (sorteerbaar, met CSV-export): weergaven en acties met het verschil met
  de vorige periode, collega's, nieuwe collega's en laatst gebruikt. Onder de naam van de tool
  staat wat er het meest gebeurde ("361× copy gegenereerd · 51× vervolgvraag gesteld").
  Openklappen toont alle acties met hun aantal, het aantal collega's en de uitsplitsing (zoals
  het soort copy), wat er niet gebeurde, de meest bekeken pagina's, en nieuw en terugkerend.
  Overzicht, Beheer en deellinks staan er alleen in met het vinkje eronder. Tools zonder
  gebruik in 90 dagen krijgen een label zodra er 90 dagen is gemeten.
- **Signalen**: geweigerde toegang per tool, foutmeldingen, bekeken deellinks en klikken op
  meldingen in Wat is er nieuw.
- **Komen collega's terug?**: van wie PSV Tools in de laatste 180 dagen voor het eerst
  gebruikte, welk deel in week 1, 4 en 12 daarna terugkwam.

Het tabblad leest hooguit 180 dagen aan dagbestanden.

## Modelgebruik

Onder **Beheer > Gebruik > Modelgebruik** (`/dashboard/beheer?tab=gebruik&weergave=modellen`)
staat per tool hoeveel prompts er naar Claude gingen, hoeveel tokens dat kostte en welk model
antwoordde. Een ander model kiezen doe je in de **Model garden** (`?tab=modellen`); elke plek
linkt daarheen (`#plek-<id>`), en de Model garden scrollt dan naar die plek.

- **Een prompt** is één vraag of opdracht aan een plek. Die kan uit meer API-aanroepen bestaan:
  de tool-rondes van de assistent, een nieuwe poging van de Playable loader of Feedback in
  mails, of analyseren en omzetten bij de Meta Ads-analyse. De tokens van alle aanroepen tellen
  bij die ene prompt.
- **Tokens in** is alles wat het model las, ook uit de cache; **uit cache** staat er apart bij.
  **Tokens uit** is wat het model schreef, met het denkwerk.
- **Het model** is het model dat antwoordde (`model` in het antwoord van de API). Draaide een
  plek in de periode op twee modellen (een wissel in de Model garden of een fallback na een
  weigering), dan staan ze er allebei.
- **Kosten** zijn indicatief: `MODEL_PRIJZEN` uit `lib/modellen/config.ts`, met cache lezen
  tegen 10% en cache schrijven tegen 125% van de invoerprijs. Een model zonder bekende prijs telt
  niet mee; dan staat er een `+`. De rekening zelf staat in de Anthropic Console.
- **Per tool**: de plekken horen bij de tool van hun pagina (`href`), zoals de vraag en de
  analyse bij DM Performance. Een plek zonder eigen tool (Controle van mails, de testpagina's,
  Ticket-analyse) staat er met zijn eigen naam. Openklappen toont per plek de modellen, het
  model van nu volgens de Model garden en de link. Plekken zonder prompts staan er ook, met het
  model van nu.
- **Per model**: prompts, aanroepen, tokens, kosten en het aandeel in alle tokens.

**Waarom altijd aan.** Er wordt geen collega bewaard: geen e-mailadres, geen code, geen tekst van
de vraag of het antwoord. Alleen de plek, het model en de aantallen tokens. Daarom staat het
los van de schakelaar bij Tools, en tellen admins en crons (zoals Controle van mails) ook mee:
die kosten net zo goed tokens.

### Meten in een plek

Elke plek die Claude aanroept, meet na het antwoord:

```ts
import { telModelgebruik } from "@/lib/modellen/meten";

const message = await client.messages.create({ ... });
telModelgebruik("dm-vraag", message);
```

Meer aanroepen voor één prompt tel je samen:

```ts
const meter = meetModelgebruik("assistent");
try {
  for (...) meter.tel(await stream.finalMessage());
} finally {
  meter.klaar();
}
```

Het wegschrijven begint meteen en loopt door na het antwoord (`after()`); het wacht nergens op
en gooit nooit een fout. Zonder Blob (lokaal, in de tests) gebeurt er niets.
`lib/modellen/gebruik.test.ts` faalt als een bestand Claude aanroept met een model uit de Model
garden (`modelVoor()`) zonder te meten.

| Bestand | Wat |
|---|---|
| `lib/modellen/meten.ts` | `telModelgebruik()` en `meetModelgebruik()` voor de plekken |
| `lib/modellen/gebruik.ts` | Vastleggen per prompt, optellen, kosten en het rapport (puur) |
| `lib/modellen/gebruik-opslag.ts` | Opslag, de cron en het rapport lezen |
| `app/api/beheer/gebruik/modellen/route.ts` | Het rapport voor Beheer (alleen admins) |
| `components/modelgebruik-beheer.tsx` | Het subtabblad |

De opslag staat onder `model/` in de map van het gebruik (`gebruik/model/` in productie,
`gebruik-test/model/` in previews en lokaal), met dezelfde opbouw en bewaartermijnen: `ruw/`
(één bestand per prompt) en `uur/` 30 dagen, `dag/` 25 maanden, en `status.json`. De cron
`/api/cron/gebruik` telt het elk kwartier op, met dezelfde code als het gebruik
(`telOpPerUurEnDag` in `lib/gebruik/bijwerken.ts`); **Nu bijwerken** in het subtabblad doet
hetzelfde.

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

### Besluit (december 2026)

We volgen het gebruik van het platform als geheel, om te bepalen waar we op doorontwikkelen en
wat meer onder de aandacht moet. Zolang de cijfers niet persoonlijk worden, is een traject met
de OR of de privacy officer niet nodig (besluit Ruud). Daarom:

- De cijfers zijn alleen voor admins, in Beheer. Er is geen melding in Wat is er nieuw.
- Er komt geen overzicht per persoon. Wil iemand dat later toch, dan moet die afweging
  (OR-instemming, AVG; zie hoofdstuk 4 van `docs/gebruik-plan.md`) opnieuw worden gemaakt.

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
(`rapport.test.ts`). Het modelgebruik staat in `lib/modellen/gebruik.test.ts`: vastleggen,
optellen, opruimen, kosten, het rapport per tool, en dat elke plek meet.
