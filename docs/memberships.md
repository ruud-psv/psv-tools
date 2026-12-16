# Memberships

Leden, aanwas, verlenging en uitval van Mijn PSV+, de PSV Fanclub en de andere memberships, uit de
[Ringside API](ringside-api.md). Pagina: `/dashboard/memberships` (Marketing > Inzichten). Alleen
aantallen.

## Wat Ringside heeft (gemeten op 16 december 2026)

- Een membership is een product van het type `Memberships` (134 in de productenlijst, ook van andere
  clubs; alleen die van PSV hebben verkoop). De wachtlijst is ook zo'n product en valt eruit.
- **Elke periode is één verkoopregel** in `/v1/sales` (`item_type = 'Membership'`), met
  `product_start_date` en `product_end_date`. Een verlenging is een nieuwe regel van dezelfde klant
  (`own_client_guid`). Datums en eigenaar waren op alle 23.812 gemeten membershipregels gevuld.
- **Een retour** zet `forward_item_id` op de oorspronkelijke regel; de retourregel zelf heeft
  `previous_item_id` en `sale_type = 'Return'`. Een reservering krijgt bij bevestiging ook
  `forward_item_id`, de bevestiging is een eigen regel. Daarmee geldt dezelfde definitie als bij een
  verkocht ticket (`lib/ringside/sales.ts`), zonder `item_type`.
- Ringside kan niet filteren op product (`product_id`, `item_type` en `product_type` worden genegeerd),
  dus de hele stroom moet één keer worden doorgelopen. Ongeveer 5% van de verkoopregels is een
  membership.

Wat er per membership in zit:

| Membership | Producten | Periode | Opmerking |
|---|---|---|---|
| Mijn PSV+ | Mijn PSV+, Mijn PSV+ (inclusief Club Card), Mijn PSV+ & Supportersvereniging PSV | een jaar vanaf aankoop | gestart 25 juni 2025 met een grote groep gratis omgezette leden (`sale_point` SYSTEM, €0); op 1 juli 2026 weer zo'n groep. Verder €15, €20 of €25, meest online |
| PSV Fanclub | PSV Fanclub, Kidsclub indien SCC | per seizoen, 1 juli tot en met 30 juni | |
| Club Card | PSV Club Card, Club Card Supportersvereniging PSV, SCC Club Card Supportersvereniging PSV | meestal tot 2099 of later | een kaart zonder einde: verlengen zegt niets, het aantal wel |
| Phoxy Club | 0 tot en met 2 jaar, 3 tot en met 6 jaar, en de varianten "indien SCC" | een jaar | alleen 2014 tot ongeveer 2020; waarschijnlijk opgevolgd door de Fanclub |
| FC PSV | 7 tot en met 10 jaar, 11 tot en met 14 jaar, en de varianten "indien SCC" | een jaar | idem |

De productenlijst van Ringside is gedeeld met andere clubs (Clubkaart, Kidsclub, FanCard van AZ,
Roda JC en anderen); die hebben bij ons geen verkoop en verschijnen dus niet. Een andere PSV-membership
met verkoop verschijnt als eigen knop met zijn eigen naam. De indeling staat in
`lib/memberships/groups.ts` en gaat op naam; een nieuwe regel werkt zonder opnieuw in te lezen.

## Definities

Per groep, zodat wisselen tussen varianten geen nieuw lid en geen stopper oplevert
(`lib/memberships/analysis.ts`):

- **Lid op een dag**: iemand met een periode waarin die dag valt. Twee periodes tegelijk tellen één keer.
- **Nieuw**: de eerste periode ooit van iemand in deze groep.
- **Verlengd**: een volgende periode die begint uiterlijk 60 dagen (`GRACE_DAYS`) na het einde van de
  vorige, ook als hij eerder ingaat. Een periode die meer dan 120 dagen vóór het einde van de vorige
  begint, is een wissel van variant en telt nergens als gebeurtenis.
- **Gestopt**: 60 dagen na het einde nog geen nieuwe periode. **Nog open**: afgelopen, maar die 60
  dagen zijn nog niet om.
- **Terug**: een nieuwe periode na een onderbreking van meer dan 60 dagen.
- **Gratis**: een periode van €0. Betaald: `price_after_discount` boven nul.
- **Seizoen**: 1 juli tot en met 30 juni. Leden in een seizoen zijn iedereen die er ergens in lid was.
- **Kaart zonder einde**: loopt meer dan vijf jaar na vandaag door. Is dat bij de meeste leden zo (Club
  Card), dan toont de pagina geen verlengcijfers.

## Inlezen

Met de verkoop mee: `/api/ringside/ingest` (cron elk uur) leest na de verkoop de memberships bij
(`lib/memberships/ingest.ts`). De verkoop laat daar altijd tijd voor over: de helft van de run zolang de
memberships nog niet compleet zijn, daarna 30 seconden. Zonder die reservering nam een volledige doorloop
van de verkoop ("Opnieuw beginnen" in Beheer > Crons) elke run het hele budget, en wachtten de
memberships uren. Een eigen cursor op `/v1/sales`, omdat de
memberships één keer de hele historie nodig hebben terwijl de verkoop al bij is; zo kan die eerste
vulling niet aan de verkoopcijfers komen. Daarna leest hij per uur alleen de nieuwe regels.

- **Eerste vulling**: ruim 15 miljoen regels, een paar uur. De ketting van de verkoopcron loopt door
  zolang de memberships nog niet bij zijn.
- **`?restartMemberships=1`** op `/api/ringside/ingest` begint de memberships opnieuw. De pagina houdt de
  vorige cijfers tot de doorloop klaar is.
- **Ververste dataset** (HTTP 205): de memberships beginnen vanzelf opnieuw, ook met behoud van de
  vorige cijfers.
- **Pauzeren** in Beheer > Crons ("Ringside-verkoop") stopt ook de memberships. **Nu draaien** start een
  run met ketting, dus ook de memberships. **Opnieuw beginnen** begint alleen de verkoop opnieuw; de
  memberships lopen gewoon door vanaf hun eigen cursor.
- `?status=1` op `/api/ringside/ingest` toont de voortgang, ook die van de memberships.

Per verkoopregel wint de laatste versie; geldt hij niet meer (retour, verwijderd), dan gaat hij eruit.
Zo bewaren we alleen geldige periodes. Na een complete doorloop rekent de run de cijfers uit
(`summary.json`); de pagina leest alleen die.

## Opslag en persoonsgegevens

Vercel Blob, onder `ringside/memberships/`:

| Bestand | Inhoud |
|---|---|
| `data.json.gz` | per geldige periode: product, vingerafdruk van de eigenaar, begin, eind, bedrag, kanaal; en de cursors |
| `summary.json` | de cijfers per groep voor de pagina; alleen aantallen |
| `state.json` | slot, laatste fout en voortgang |

Per persoon alleen een vingerafdruk van de klant-GUID (`ownerFingerprint()`, niet terug te rekenen).
Geen naam, adres, geboortedatum of klantnummer. De pagina toont alleen totalen.

## Controle

In het antwoord van `/api/ringside/ingest` (`memberships.status.checks`):

- `missingDates`: geldige regels zonder begin- of einddatum; die krijgen de transactiedatum en een jaar.
- `missingOwner`: geldige regels zonder eigenaar; die tellen niet mee.
- `unknownProduct`: membershipregels van een product dat niet in de productenlijst staat.
