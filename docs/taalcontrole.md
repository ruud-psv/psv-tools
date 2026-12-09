# Taalcontrole voor mails uit Asana

> Status: **fase 1 gebouwd**: vaste regels voor echte fouten en de huisstijl, in de mails die
> de automaat uit een Asana-brief maakt. Fase 2 (voorstellen voor spelling) en fase 3 staan
> onderaan.

## Waarom

De automaat zet een content brief uit Asana om naar een mail in Maileon
(`docs/maileon-concept.md`). Tot nu toe bleef de tekst letterlijk wat de aanvrager schreef,
dus ook met de fouten erin. Een voorbeeld uit de brief van 9 december (PSV - Vitesse, "Zien
we je morgen?"):

| Waar | In de brief | In de mail |
|---|---|---|
| Onderwerp | `…KNVB Beker!🏆` | `…KNVB Beker! 🏆` |
| Copy | `bekeravontuur!🏆We nemen het…` | `bekeravontuur! 🏆 We nemen het…` |
| Copy | `vanaf €15.` | `vanaf € 15.` |
| Footer | `…interesse hebt in PSV Kaartverkoop` | `…interesse hebt in PSV Kaartverkoop.` |

## Uitgangspunt: wat de aanvrager schreef, tenzij het zeker fout is

| Soort | Voorbeelden | Wat PSV Tools doet |
|---|---|---|
| **Zeker fout** | spaties (dubbel, vóór een leesteken, ontbrekend na een leesteken of rond een emoji), geen punt achter de footer of een gewone alinea | Verbetert het en meldt het onder **Verbeterd in de mail** |
| **Huisstijl** (Rood-Witte Boekje) | `€ 15,-`, `21.00 uur`, `PSV - Vitesse`, `Philips Stadion`, namen als `FANstore` | Verbetert het en meldt het onder **Verbeterd in de mail** |
| **Spelling en grammatica** | dt-fouten, tikfouten, "via onderstaande formulier" | Nog niets. Fase 2: alleen een voorstel onder **Let op** |
| **Stijl en toon** | lange zinnen, woordkeuze | Niets. Daarvoor is de Huisstijl Checker |

**De brief in Asana blijft zoals hij is.** PSV Tools schrijft nooit in de beschrijving van de
taak. De verbetering staat alleen in de mail, en de reactie in Asana zegt wat er veranderde.
Zo leert de aanvrager ervan, en kan die bezwaar maken.

## Hoe het werkt

### De module `lib/taal/`

Los van de brief-lezer, zodat later ook de Mail Builder en de Huisstijl Checker dezelfde
regels kunnen gebruiken. Puur (geen netwerk), zodat de pagina en de automaat precies hetzelfde
doen.

| Bestand | Wat |
|---|---|
| `lib/taal/regels.ts` | De regels. Elke regel: `id`, uitleg in gewone taal (zo staat hij in de reactie), de paragraaf in het Rood-Witte Boekje, en voorbeelden "fout → goed" en "niet aanraken" |
| `lib/taal/woordenlijst.ts` | Namen in de schrijfwijze van PSV en de clubs voor de wedstrijdaanduiding. **Eigenaar: Brand & Design** |
| `lib/taal/verbeter.ts` | `verbeterTekens` (de regels toepassen) en `metSlotteken` (een punt of dubbele punt aan het eind) |
| `lib/taal/regels.test.ts` | Alle voorbeelden uit `regels.ts`, wat nooit mag veranderen, en de echte briefs |

De bron van de regels is Het Rood-Witte Boekje (`packages/psv-branding/tekst/rood-witte-boekje.md`).
Een regel die daar niet in staat en geen echte taalfout is, komt er niet in.

### Plek in de keten

```
Asana-taak
  → leesBrief            velden: onderwerp, snippet, copy, footer
  → verbeterTekens       stap 1: spaties, emoji, bedragen, tijden, wedstrijden, namen
  → copyNaarBlokken      aanhef, titels, knoppen, opsommingen, alinea's
      → metSlotteken     stap 2: punt achter een gewone alinea
  → metSlotteken         stap 2: punt achter de footer
  → bouwOpzet → mailUitOpzet → Maileon
```

Twee stappen, omdat de brief-lezer de opbouw afleidt uit de tekst zelf: een korte regel
zonder punt met tekst eronder is een **titel**. Zet stap 1 al punten achter regels, dan
verdwijnen de titels.

- **Stap 1** (`briefNaarMail`, direct na `leesBrief`) verandert alleen tekens binnen een
  regel. Een test op alle echte briefs en testtaken bewaakt dat de opbouw (aanhef, titels,
  knoppen, afsluiting) precies gelijk blijft.
- **Stap 2** (`copyNaarBlokken`, waar de rol van elke alinea bekend is) zet een punt achter
  een gewone alinea die op een letter of cijfer eindigt en minstens drie woorden heeft. Volgt
  er een opsomming of `DYNAMISCH:`, dan een dubbele punt. Nooit achter een titel, knop,
  opsomming, aanhef of slotzin, en niet na een link of placeholder. De footer krijgt ook een
  punt (`briefNaarMail`).

### Wat de regels nooit aanraken

- links (ook `psv.nl/…` zonder https), e-mailadressen en Maileon-tokens (`[[…]]`, `{VOORNAAM}`);
- placeholders als `<KORTINGSCODE>`: de controle "Nog in te vullen" ziet ze daarna nog;
- inspringing aan het begin van een regel: die betekent "opsomming";
- getallen als `7,50`, `21.00` en `2026-2027`, en afkortingen als `o.a.`;
- samenstellingen met PSV (`PSV-supporters`, `PSV'er`);
- woorden die helemaal in hoofdletters staan (een knop of kop).

De opmaak uit de brief (vet, cursief, links; `lib/asana/rijke-tekst.ts`) blijft staan; de
regels kijken erdoorheen. Twee keer verbeteren geeft hetzelfde resultaat.

## De regels

| Regel | Fout → goed | Bron |
|---|---|---|
| Spatie rond een emoji | `avontuur!🏆We` → `avontuur! 🏆 We` | |
| Spatie na een leesteken | `Vitesse.De winnaar` → `Vitesse. De winnaar`; `jacht,samen` → `jacht, samen` | |
| Geen spatie vóór een leesteken | `erbij ?` → `erbij?` | |
| Eén spatie | `jij  erbij` → `jij erbij` (zonder melding: in HTML zie je het verschil niet) | |
| Punt aan het eind | footer en gewone alinea's; dubbele punt vóór een lijst | |
| Bedrag | `€15 per stuk` → `€ 15,- per stuk`; aan het eind van een zin of vóór een leesteken korter: `vanaf €15.` → `vanaf € 15.`; `€12,50` → `€ 12,50` | 2.7 |
| Tijd | `21:00 uur` → `21.00 uur`; `21.00u` → `21.00 uur` | 2.7 |
| Wedstrijd | `PSV-Vitesse`, `PSV – Vitesse` → `PSV - Vitesse` (alleen clubs uit de woordenlijst) | 2.7 |
| Lang streepje | `—` → ` – ` | 2.7 |
| Stadion | `PSV-stadion`, `PSV Stadion` → `Philips Stadion` | 3.2 |
| Namen | `Fanstore` → `FANstore`, `KNVB beker` → `KNVB Beker`, `PSVer` → `PSV'er` | 2.2, 3 |

Een uur zet PSV Tools er niet bij: `om 21:00` wordt `om 21.00`, niet `om 21.00 uur`, omdat
een tijd ook in een reeks kan staan (`09.00 - 17.00 uur`).

## Wat de aanvrager ziet

Een punt van de soort **verbeterd** (`Punt.soort` in `lib/asana/brief.ts`), naast "nodig" en
"let op". Het houdt het concept niet tegen. Op de pagina `/marnix/maileon-concept` en in de
reactie in Asana (`lib/asana/reactie.ts`) staat het na "Let op". Per regel één punt, met de
velden en hooguit twee voorbeelden:

> **Verbeterd in de mail** (de brief in Asana is niet aangepast)
> • Spatie rond een emoji (onderwerp, copy): "…de Eurojackpot KNVB Beker! 🏆" en "Morgen start ons bekeravontuur! 🏆 We nemen het om…"
> • Bedrag zoals in het Rood-Witte Boekje (copy): "…jouw tickets al vanaf € 15."
> • Punt aan het eind (footer): "…hebt in PSV Kaartverkoop."

De reactie "Nog niet klaar voor Maileon" noemt de verbeteringen niet; die komen bij het
concept. De versie van de brief (`briefHash`) is een hash van de brief zelf en verandert dus
niet door een verbetering: de automaat reageert niet vaker dan eerst.

## De woordenlijst

`lib/taal/woordenlijst.ts` is van **Brand & Design**. Een nieuwe naam of club meldt B&D bij
een ontwikkelaar, die hem op de lijst zet; de test controleert de lijst op dubbelen. Zet alleen
namen op de lijst die nooit iets anders betekenen ("Jong PSV" staat er niet op, want "een jong
PSV-team" is geen naam).

Het Rood-Witte Boekje loopt op een paar punten achter: het noemt de "TOTO KNVB Beker" en de
teams van 2024-2025. De woordenlijst volgt de briefs (Eurojackpot KNVB Beker); het boekje zelf
bijwerken is ook aan B&D.

## Ook bij de bron oplossen

De standaardzin voor de footer in het sjabloon van de content brief in Asana eindigt zonder
punt: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je interesse hebt in {NAAM
OPT-IN}". In 6 van de 11 echte briefs in de tests staat die fout. PSV Tools vangt hem op, maar
zet de punt ook in het sjabloon.

## Volgende fases

### Fase 2: voorstellen voor spelling en grammatica

Besloten: **alleen voorstellen**, niet zelf verbeteren.

- Claude krijgt de copy met het Rood-Witte Boekje als achtergrond en geeft een lijst terug
  (`origineel`, `voorstel`, `soort`, `uitleg`) volgens een JSON-schema; geen herschreven tekst,
  want dan verandert ook de toon.
- Een controle in code gooit elk voorstel weg dat niet precies zo in de tekst staat, meer dan
  een paar woorden verandert, of links, getallen, data of namen uit de woordenlijst raakt.
- In de reactie als "let op": `Taal: "via onderstaande formulier" → "via onderstaand formulier"?`
- Een eigen plek in de Model garden (`lib/modellen/config.ts`, id `taalcontrole`). Eén vraag
  per versie van de brief; valt Claude uit, dan gaat het concept door zonder voorstellen.

### Fase 3

- Dezelfde regels in de Mail Builder, bij Download, met een knop "Verbeter".
- De Huisstijl Checker naar dezelfde regels.
- De woordenlijst in Beheer, als B&D hem vaak wil aanpassen zonder ontwikkelaar.
