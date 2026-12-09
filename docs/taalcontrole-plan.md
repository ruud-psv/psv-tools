# Taalcontrole voor mails uit Asana: opzet

> Status: **voorstel**, nog niet gebouwd. Eerst de beslissingen onderaan, dan fase 1.

## 1. Het probleem

De automaat zet een content brief uit Asana om naar een mail in Maileon
(`docs/maileon-concept.md`). De tekst blijft daarbij **letterlijk** wat de aanvrager
schreef (`lib/asana/brief.ts`, kopcommentaar). Dat is bewust: de aanvrager is eigenaar van de
copy. Maar zo komen ook de fouten uit de brief mee in de mail.

Voorbeeld uit de ronde van 9 december (PSV - Vitesse, "Zien we je morgen?"):

| Waar | In de brief | Hoort |
|---|---|---|
| Onderwerp | `…KNVB Beker!🏆` | `…KNVB Beker! 🏆` |
| Copy | `bekeravontuur!🏆We nemen het…` | `bekeravontuur! 🏆 We nemen het…` |
| Copy | `vanaf €15.` | `vanaf € 15,-.` (Rood-Witte Boekje, 2.7) |
| Footer | `…interesse hebt in PSV Kaartverkoop` | `…interesse hebt in PSV Kaartverkoop.` |

## 2. Uitgangspunt: letterlijk, tenzij het zeker fout is

We delen taalfouten in vier soorten in. Alleen de eerste twee verbetert PSV Tools zelf.

| Soort | Voorbeelden | Wat PSV Tools doet |
|---|---|---|
| **A. Zeker fout** | spaties (dubbel, vóór een leesteken, ontbrekend na een leesteken of rond een emoji), geen punt achter de footer of een gewone alinea | Verbetert het en meldt het onder **Verbeterd** |
| **B. Huisstijl** (Rood-Witte Boekje) | `€ 15,-`, `21.00 uur`, `PSV - Vitesse`, `Philips Stadion`, eigennamen zoals `FANstore` | Verbetert het en meldt het onder **Verbeterd** |
| **C. Spelling en grammatica** | dt-fouten, tikfouten, "via onderstaande formulier" | Stelt een verbetering voor onder **Let op**; de aanvrager beslist (fase 2) |
| **D. Stijl en toon** | lange zinnen, woordkeuze | Niets. Daarvoor is de Huisstijl Checker |

Waarom C niet automatisch: daar is een taalmodel voor nodig, en dat kan het mis hebben of
te veel herschrijven. A en B zijn vaste regels met tests: die doen elke keer hetzelfde.

**De brief in Asana blijft zoals hij is.** PSV Tools schrijft nooit in de beschrijving van
de taak. De verbetering staat alleen in de mail, en de reactie in Asana zegt wat er is
veranderd. Zo leert de aanvrager ervan, en kan die bezwaar maken.

## 3. Waar het leeft

### Een eigen module: `lib/taal/`

Los van de brief-lezer, zodat de Mail Builder, de Huisstijl Checker en later Playable
dezelfde regels kunnen gebruiken. Puur (geen netwerk), want `briefNaarMail` draait ook in de
browser.

| Bestand | Wat |
|---|---|
| `lib/taal/regels.ts` | De vaste regels (A en B). Elke regel: `id`, uitleg in gewone taal, bron (paragraaf in het Rood-Witte Boekje), en voorbeelden "fout → goed" en "niet aanraken" |
| `lib/taal/woordenlijst.ts` | Eigennamen in de goede schrijfwijze (`PSV Kaartverkoop`, `Eurojackpot KNVB Beker`, `Philips Stadion`, `FANstore`) en de clubnamen voor de wedstrijdaanduiding |
| `lib/taal/verbeter.ts` | Past de regels toe op een tekst en geeft de nieuwe tekst plus een lijst wijzigingen terug |
| `lib/taal/regels.test.ts` | Draait alle voorbeelden uit `regels.ts` als test, plus de echte briefs (zie 7) |
| `lib/taal/voorstellen.ts` | Fase 2: de vraag aan Claude (alleen op de server) |

De regels staan in code, niet in een instelling in Beheer: ze veranderen weinig, en zo heeft
elke regel een test. Wil Digital later zelf eigennamen toevoegen zonder ontwikkelaar, dan kan
de woordenlijst naar Beheer (fase 3).

**Bron van de regels** is het Rood-Witte Boekje (`packages/psv-branding/tekst/rood-witte-boekje.md`).
Een regel die daar niet in staat en geen echte taalfout is, komt er niet in.

### Plek in de keten

```
Asana-taak
  → leesBrief            velden: onderwerp, snippet, copy, footer
  → [taal: tekens]       stap 1: spaties, emoji, notaties, eigennamen
  → copyNaarBlokken      aanhef, titels, knoppen, opsommingen, alinea's
  → [taal: zinnen]       stap 2: slotpunt, alleen bij gewone alinea's en de footer
  → bouwOpzet → mailUitOpzet → Maileon
```

Twee stappen, omdat de brief-lezer de opbouw afleidt uit de tekst zelf. Een "korte regel
zonder punt, met tekst eronder" is een **titel** (`isTitel`). Zet stap 1 al punten achter
regels, dan verdwijnen de titels. Daarom:

- **Stap 1** (in `briefNaarMail`, direct na `leesBrief`) verandert alleen tekens binnen een
  regel. De opbouw blijft precies gelijk.
- **Stap 2** (in `copyNaarBlokken`, waar de rol van elke alinea al bekend is) zet een punt
  achter een gewone alinea die op een letter of cijfer eindigt, en achter de footer. Nooit
  achter een titel, knop, opsomming, aanhef of slotzin. Komt er een opsomming of
  `DYNAMISCH:` na de alinea, dan een dubbele punt in plaats van een punt.

### Wat de regels nooit aanraken

- links (ook `psv.nl/…` zonder https), e-mailadressen en Maileon-tokens (`[[…]]`, `{VOORNAAM}`);
- placeholders als `<KORTINGSCODE>` en `XX maart`: die moet de controle "Nog in te vullen"
  blijven zien;
- de opmaaktekens uit `lib/asana/rijke-tekst.ts` (vet, cursief, links); een regel kijkt er
  doorheen (`!` + vet + `🏆We` is nog steeds een ontbrekende spatie);
- inspringing aan het begin van een regel: die betekent "opsomming" (`isOpsomming`);
- getallen als `7,50`, `21.00`, `2026-2027` en afkortingen als `t/m` en `o.a.`;
- samenstellingen met PSV (`PSV-supporters`, `PSV'er`): alleen tussen twee clubnamen uit
  de woordenlijst wordt een streepje `PSV - Vitesse`.

## 4. De regels voor fase 1

| Regel | Fout → goed | Soort | Bron |
|---|---|---|---|
| Spatie rond emoji | `avontuur!🏆We` → `avontuur! 🏆 We` | A | |
| Spatie na een leesteken | `bij ons.We` → `bij ons. We`; `ja,we` → `ja, we` | A | |
| Geen spatie vóór een leesteken | `erbij ?` → `erbij?` | A | |
| Eén spatie | `de  beker` → `de beker` (niet aan het begin van een regel) | A | |
| Punt achter de footer | `…PSV Kaartverkoop` → `…PSV Kaartverkoop.` | A | |
| Punt achter een gewone alinea | `…aan te vullen waar nodig` → `…waar nodig.` | A | |
| Bedragen | `€15` → `€ 15,-`; `€12,50` → `€ 12,50` | B | 2.7 |
| Tijden | `21:00 uur` → `21.00 uur` | B | 2.7 |
| Wedstrijd | `PSV – Vitesse`, `PSV-Vitesse` → `PSV - Vitesse` | B | 2.7 |
| Geen em dash | `—` → `–` (met spaties) | B | 2.7 |
| Stadion | `PSV-stadion`, `PSV Stadion` → `Philips Stadion` | B | 3.2 |
| Eigennamen | `Fanstore` → `FANstore`, `KNVB beker` → `KNVB Beker` | B | 2.2, 3 |

De regels lopen over onderwerp, snippet, copy (titels, tekst, knoppen, aanhef, afsluiting)
en footer. Twee keer draaien geeft hetzelfde resultaat.

## 5. Wat de aanvrager ziet

Een nieuw soort punt naast "nodig" en "let op": **verbeterd** (`Punt.soort` in
`lib/asana/brief.ts`). Het houdt het concept niet tegen. Het staat op de pagina
`/marnix/maileon-concept` en in de reactie in Asana (`lib/asana/reactie.ts`), na
"Let op":

> **Verbeterd in de mail** (de brief in Asana is niet aangepast)
> • Spatie rond 🏆: "bekeravontuur! 🏆 We nemen…" (ook in het onderwerp)
> • Bedrag zoals in het Rood-Witte Boekje: "€ 15,-"
> • Punt achter de footer

Gelijke verbeteringen worden één regel ("Spatie rond 🏆, 2 keer"), zodat de reactie kort
blijft. De versie van de brief (`briefHash`) verandert niet door een verbetering: die is een
hash van de brief zelf. De automaat reageert dus niet vaker dan nu.

## 6. Fase 2: voorstellen van Claude

Voor spelling en grammatica (soort C) zijn vaste regels niet genoeg. Een voorbeeld uit de
echte briefs: "via onderstaande formulier" (moet "onderstaand formulier" zijn).

- **Alleen voorstellen**, geen herschreven tekst. De Huisstijl Checker geeft de hele tekst
  verbeterd terug; dat willen we hier niet, want dan verandert ook de toon. Claude geeft een
  lijst terug (`origineel`, `voorstel`, `soort`, `uitleg`) volgens een JSON-schema, met het
  Rood-Witte Boekje als achtergrond.
- **Controle in code** op elk voorstel: `origineel` staat precies zo in de tekst, het
  voorstel is een kleine wijziging (hooguit een paar woorden), en links, getallen, data en
  namen uit de woordenlijst blijven gelijk. Anders valt het voorstel weg.
- **In de reactie** als "let op": `Taal: "via onderstaande formulier" → "via onderstaand formulier"?`
- **Een eigen plek in de Model garden** (`lib/modellen/config.ts`, id `taalcontrole`),
  zodat een admin het model kan kiezen. Eén vraag per versie van de brief; de automaat
  verwerkt een versie toch al maar één keer.
- **Valt Claude uit, dan gaat het concept gewoon door**, zonder voorstellen. Taal houdt een
  mail nooit tegen.

Blijken de voorstellen na een paar weken betrouwbaar, dan kunnen we één soort (bijvoorbeeld
tikfouten) ook automatisch laten verbeteren, als "verbeterd". Dat is een aparte beslissing.

## 7. Testen

- Elke regel heeft voorbeelden "fout → goed" en "niet aanraken" in `regels.ts`; de test
  draait ze allemaal.
- De echte briefs uit `lib/asana/brief.fixtures.ts` gaan door de regels heen, met per brief
  de verwachte verbeteringen. Elke nieuwe echte brief die er later bij komt, controleert zo
  ook de taalregels.
- `testtaken.test.ts` blijft eisen dat elke testtaak een concept geeft zonder "nodig".

**Eerste meting** (een prototype van de regels op de 10 echte briefs uit de fixtures en de
brief van 9 december):

| Regel | Raak | Waar |
|---|---|---|
| Punt achter de footer | 6 van 11 | Vooral de standaardzin uit het sjabloon (zie 8) |
| Bedragen | 2 | `€15`; `€12,50` naast `€ 12,50` in dezelfde brief |
| Wedstrijd | 2 | `PSV – Vitesse`, `PSV – FC Utrecht` |
| Punt achter een alinea | 2 | Real Madrid: een zin vóór een knop, en een zin vóór `DYNAMISCH:` (dat wordt een dubbele punt) |
| Spatie rond emoji | 1 | De brief van 9 december (copy en onderwerp) |

De tekenregels (stap 1) gaven in de tekst van de mails geen verkeerde verbeteringen. Het
prototype kende de opbouw van de brief nog niet en raakte daardoor ook tekst die niet in de
mail komt (`✌️Voor marketeer:` in Briefing MI), een onderwerp en een alinea met een knop.
Daarom draaien de regels op de gelezen velden, en de punt-regel alleen op gewone alinea's,
zoals in 3 staat.

## 8. Ook bij de bron oplossen

- **Het sjabloon in Asana.** De standaardzin voor de footer eindigt zonder punt:
  "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in {NAAM OPT-IN}".
  Elke aanvraag neemt die fout over. Zet de punt in het sjabloon van de content brief; de
  regel in PSV Tools vangt de oude taken op.
- **Het Rood-Witte Boekje** noemt nog de "TOTO KNVB Beker" en de teams van 2024-2025. De
  woordenlijst in `lib/taal/` volgt de briefs (Eurojackpot KNVB Beker); het boekje zelf
  bijwerken is aan Brand & Design.

## 9. Fasering

| Fase | Wat | Omvang |
|---|---|---|
| **1** | `lib/taal/` met de regels uit 4, in `briefNaarMail` en `copyNaarBlokken`; punt "verbeterd" op de pagina en in de reactie; tests en de meting op de echte briefs; punt in het Asana-sjabloon | Klein: één wijziging |
| **2** | Voorstellen van Claude als "let op", met de controle in code en een plek in de Model garden | Middel |
| **3** | Dezelfde regels in de Mail Builder (bij Download, met een knop "Verbeter"), de Huisstijl Checker naar dezelfde module, de woordenlijst eventueel naar Beheer | Later |

## 10. Beslissingen nodig

1. **Huisstijl automatisch?** Bedragen, tijden, wedstrijden en eigennamen (soort B)
   automatisch verbeteren, of alleen melden? Advies: automatisch, het is een vaste afspraak
   uit het boekje, en de reactie laat zien wat er veranderde.
2. **Bedragen: `€ 15,-` of `€ 15`?** Het boekje zegt `€ 15,-`. Aan het eind van een zin wordt
   dat `€ 15,-.`. Is dat wat Ticketing wil, of alleen de spatie (`€ 15`)?
3. **Spelling (fase 2): voorstellen of verbeteren?** Advies: eerst alleen voorstellen.
4. **Wie houdt de woordenlijst bij?** Advies: Digital meldt nieuwe eigennamen, een
   ontwikkelaar zet ze erin, tot het aantal wijzigingen om Beheer vraagt.

## 11. Wat is er nieuw

Bij livegang van fase 1 komt er een melding in `lib/nieuw.ts`. Concept, nog ter goedkeuring:

> **Mails uit Asana zonder kleine taalfouten**
> PSV Tools verbetert nu ontbrekende spaties en punten en schrijft bedragen, tijden en
> wedstrijden zoals in het Rood-Witte Boekje. In de reactie in Asana zie je wat er is
> aangepast.
