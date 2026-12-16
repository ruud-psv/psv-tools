# Verkoopverloop (vrije verkoop en resale)

Hoe de verkoop van een wedstrijd verloopt naar de wedstrijddag toe, uitgesplitst naar
soort ticket, voor [Ticketing Stadion](ticketing-stadion.md) en
[Ticketing Herdgang](ticketing-herdgang.md). Vervangt de snapshots van de XML-feed.

## Stand

| Fase | Wat | Stand |
|---|---|---|
| 0 | Meten in Ringside hoe resale en seizoenkaart te herkennen zijn | klaar (10 november 2026) |
| 1 | Nieuwe ingest: verkoop per dag en per reeks, met terugwerkende kracht | gebouwd |
| 2 | Lopende wedstrijden uit de stoelstatus, meting per uur, eindstand bevriezen | deels: aanbod per dag en de eindstand per stoel worden bewaard (zie [ticketing-stadion.md](ticketing-stadion.md)) |
| 3 | Grafiek in Ticketing Stadion: vrije verkoop / resale, spreiding van eerdere wedstrijden, piekdagen | nog niet |
| 4 | Dezelfde grafiek in Ticketing Herdgang | nog niet |
| 5 | Opruimen: `.github/workflows/ticket-snapshot.yml` roept een route aan die niet meer bestaat | nog niet |

## Reeksen

Per verkocht ticket (de definitie uit `lib/ringside/sales.ts`), de eerste regel die past:

| Reeks | Regel in `/v1/sales` |
|---|---|
| `resale` | `is_venue_resale = true`: het ticket van de koper uit de resale |
| `vrijkaart` | `price_type_group = 'Vrijkaarten'`, of `price_type` begint met `Vrijkaart` |
| `seizoenkaart` | `subscription_instance_id` gevuld |
| `vrij` | de rest: losse verkoop |

Wat de meting liet zien:

- **Seizoenkaart.** Een seizoenkaarthouder heeft per wedstrijd een gewone `Ticket`-regel
  op het `Event`-product, met `subscription_instance_id`, kanaal `Internal` en verkooppunt
  `SYSTEM`. De datum is het moment waarop die tickets zijn aangemaakt (begin augustus).
  `product_type = 'Series'` zegt alleen welk product de seizoenkaart is. Het veld is
  breder dan de seizoenkaart: ook een Europees ticket met 100% korting en een reeks
  vrijkaarten hebben het.
- **Resale.** `is_venue_resale` is bij tickets altijd `true` of `false`. De regel van de
  koper heeft de datum van de aankoop en in `previous_ticket_id` het ticket van de
  verkoper. De kaart van de verkoper is dan vervallen (`Resold - Refunded`) en telt niet
  meer mee; een doorverkocht ticket staat dus alleen bij `resale`.
- **Datum.** `transaction_date` is UTC met tijd. We tellen per Nederlandse kalenderdag.
- **Niet in de API-spec, wel in de stroom:** `resale_status`, `transfer_status`,
  `manifest_id`, `previous_ticket_id`, `new_ticket_id`, `original_sales_item_id`.

**Ticketing Stadion laat de seizoenkaarten en vrijkaarten weg** uit de grafieken, het
tempo en de vergelijkingen (`readMatchSales()`): ze zijn geen verkoop voor de wedstrijd
zelf. Seizoenkaarten staan bovendien als één piek op de dag dat ze zijn aangemaakt. De reeks zelf blijft bewaard.
`/api/ticket-history` (rapportages) telt ze wel mee, omdat het daar om de bezetting gaat.

Parkeren en andere vakken die niet op de plattegrond staan, tellen apart (`otherTotal`)
en niet in de reeksen. Dat geldt voor PSV 1 thuis (Philips Stadion) en voor Jong PSV en
PSV Vrouwen (De Herdgang). Past geen enkel vak op de plattegrond, dan telt alles mee.

## Opslag

Vercel Blob, onder `ringside/verloop/`. Alleen aantallen, geen persoonsgegevens.

| Bestand | Inhoud |
|---|---|
| `live.json.gz` | wat de pagina's lezen: per wedstrijd, per reeks, een aantal per kalenderdag |
| `work.json.gz` | een doorloop die nog bezig is; vervangt `live` pas als hij compleet is |
| `state.json` | voortgang, het slot en de controles |

- **Per kalenderdag** en niet per dag-tot-de-wedstrijd: wordt een wedstrijd verplaatst,
  dan verschuift alleen de as. `readEventSales()` rekent om naar dagen tot de wedstrijd.
- **De cursors staan in het databestand.** Cursor en tellingen worden zo in één keer
  geschreven en lopen nooit uit elkaar.
- **Een onleesbaar bestand is een fout**, geen lege lijst. De run stopt en schrijft niets.

De bestanden van de vorige ingest (`ringside/sales-by-event.json` en
`ringside/ingest-state.json`) worden niet meer gelezen en kunnen weg.

## Ingest

`/api/ringside/ingest`, cron elk uur (`lib/ringside/sales-ingest.ts`). Elke run werkt de
productenlijst bij tot het eind en leest daarna de verkoop vanaf de cursor.

- **Eerste vulling:** ruim 15 miljoen regels, een paar uur. Een run start zelf de
  volgende. Tot hij klaar is, hebben de pagina's geen verkoop per dag.
- **`?restart=1`** begint een nieuwe doorloop. De pagina's houden de oude cijfers tot de
  nieuwe compleet is.
- **Ververste dataset.** SeatGeek ververst af en toe alles; Ringside antwoordt dan op een
  oude cursor met HTTP 205. De ingest begint dan vanzelf opnieuw, weer met behoud van de
  oude cijfers. `resets` en `lastResetAt` in het antwoord laten zien of dat gebeurd is.
- **Memberships rijden mee.** Na de verkoop leest dezelfde run de memberships bij (de verkoop
  laat de helft van de run over zolang die niet compleet zijn, daarna 30 seconden), met een eigen cursor (`lib/memberships/ingest.ts`). Zolang die nog niet
  bij zijn, start de run ook de volgende. `?restartMemberships=1` begint alleen de
  memberships opnieuw. Zie [memberships.md](memberships.md).

### Wat er misging met de vorige ingest

Op 20 oktober 2026 ververste SeatGeek de dataset. De vorige ingest las de lege body van
de 205 als JSON en liep daar elke run op vast (`Unexpected end of JSON input`). Daarnaast
was het bestand met tellingen leeg geraakt: was het één keer niet te lezen, dan begon de
run met een lege lijst en schreef die terug. En de productenlijst werd maar één keer
gelezen, zodat later aangemaakte wedstrijden nooit verkoop kregen.

## Controles

Het antwoord van `/api/ringside/ingest` heeft een blok `check`:

- **`outOfOrder`**: regels die in de doorloop niet oplopen op `sales_item_id`. Zonder register
  betekent een getal boven 0 dat er dubbel geteld kan zijn; met register vangt dat het op.
- **`replaced`**, **`removed`** en **`registryMismatch`**: zie "Register per ticket" hieronder.
- **`unknownProduct`**: verkochte tickets van een product dat niet in de productenlijst
  staat; die zijn niet geteld.
- **`resale`**: een steekproef die de regel van de koper koppelt aan de vervallen kaart
  van de verkoper. `sellerEarlier` betekent dat de verkoper zijn oorspronkelijke
  verkoopdatum houdt. Dan kan een doorverkocht ticket ook bij de vrije verkoop meetellen
  op de dag dat het voor het eerst verkocht werd.

## Register per ticket: de laatste versie wint

Ringside levert een regel opnieuw aan als hij wijzigt: een kaart die in de resale gezet wordt,
een retour, een doorverkoop. Optellen telde zo'n ticket dan nog een keer en haalde een retour er
niet af. Dat gebeurde ook tijdens een doorloop van een paar uur: wat in die tijd veranderde,
kwam er los achteraan (de doorloop van 24 november 2026 had 17.395 regels buiten volgorde).

Sinds 25 november 2026 houdt de cron voor elke wedstrijd die nog komt per ticket bij wat hij
heeft geteld: reeks, dag, bedrag en vakprijs (`TicketRegistry` in
`lib/ringside/sales-series.ts`, op een korte sleutel van `sales_item_id`). Komt een regel opnieuw
binnen, dan gaat de oude bijdrage eraf en de nieuwe erbij; is het geen verkocht ticket meer
(retour, doorverkocht, verwijderd), dan gaat hij er alleen af. Gespeelde wedstrijden veranderen
niet meer: die vallen uit het register en tellen op zoals eerst.

- Het register staat in een eigen bestand (`ringside/verloop/register-live.json.gz` en
  `register-work.json.gz`), met de cursor van de data waar het bij hoort. Alleen de cron leest
  het; de pagina's niet. De cron schrijft eerst de data en dan het register.
- Alleen data die met het register begonnen is, gebruikt het (`tracksTickets`): halverwege
  beginnen zou de tickets van daarvoor niet kennen. Data van daarvoor telt op zoals eerst, tot
  een nieuwe doorloop (`?restart=1`, of "Opnieuw beginnen" in Beheer > Crons).
- Controles in `check`: `replaced` (gewijzigde tickets vervangen), `removed` (eraf),
  `merged` (regels van een ticket dat al telde, zie hieronder) en `registryMismatch` (het
  register paste niet bij de data; moet 0 zijn). `outOfOrder` zegt met het register niets meer
  over dubbeltellingen.

### Eén ticket, meerdere regels (sinds 10 december 2026)

Eén ticket kan meerdere verkoopregels hebben, elk met een eigen `sales_item_id`. De definitie
van een verkocht ticket telt daarom `COUNT(DISTINCT product_item_id)` (zie
[ringside-api.md](ringside-api.md)). Het register keek eerst alleen naar `sales_item_id` en telde
zo'n ticket bij komende wedstrijden meer dan eens. Dat bleek bij de recette: ruim 10.000 tickets
in de vrije verkoop van één wedstrijd, waar het er een paar duizend horen te zijn.

Nu is de sleutel het ticket (`itemKey()`: `product_item_id`, of de regel als die ontbreekt). Per
ticket telt de laatst binnengekomen verkochte regel; die staat in de bijdrage (`row`). Vervalt
een andere regel van hetzelfde ticket, dan blijft het staan; vervalt de regel die telt, dan gaat
het eraf. Data die nog per regel telde (zonder `ticketKeys: "item"`) bouwt de cron vanzelf
opnieuw op; de pagina's houden tot die doorloop klaar is de vorige cijfers.

Bij thuiswedstrijden van PSV 1 houdt de cron ook bij waaruit de vrije verkoop bestaat, per
`price_type_group / price_type` (`freeBreakdown`). Die staat op de wedstrijdpagina onder de
recette ("Waaruit bestaat de vrije verkoop?"), zodat Ticketing kan zien of er iets in zit dat
geen vrije verkoop is.

## Opbrengst (voor de recette)

Naast het aantal telt de verkoop per dag ook de opbrengst, in centen, per reeks en dag
(`standCents` en `otherCents` op de opgeslagen wedstrijd; `revenueCents` in `EventSales`).
De prijs per ticket is `price_after_discount`, met `total_price` als terugval
(`ticketPriceCents()` in `lib/ringside/sales-series.ts`). Vastgesteld op de probe van
24 november 2026: een losse kaart heeft daar de lijstprijs, een wedstrijdkaart uit een
seizoenkaart 0, een resale-aankoop de prijs die de koper betaalde. Btw en servicekosten
staan in deze dataset op 0: de bedragen zijn inclusief btw. `total_payment` is niet
bruikbaar (ook 0 bij verkochte tickets).

Bedragen tellen alleen bij wedstrijden die ze vanaf het begin van de doorloop bijhouden;
anders zou een half bedrag compleet lijken. Bestaande data krijgt ze dus pas na een nieuwe
doorloop (`/api/ringside/ingest?restart=1`). Tot die klaar is, houden de pagina's de oude
cijfers en is `revenueCents` `null`.

Bij thuiswedstrijden van PSV 1 telt de doorloop ook per vak hoe vaak elke `list_price` voorkwam
bij tickets met prijssoort `Normaal` (`listPrices`). De meest voorkomende is de prijs van het
vak in de vrije verkoop (`areaPrices()`). Volgens Ticketing is de resaleprijs altijd gelijk aan
de prijs van het vak in de vrije verkoop; daarmee rekent de recette de waarde van het
resale-aanbod uit. Ook een wedstrijdkaart uit een seizoenkaart heeft de lijstprijs van zijn
vak (met de korting apart), dus elk vak met tickets heeft een prijs.
