# Mail Briefer (test)

Testpagina op `/marnix/mail-briefer`: een collega van een exploitatie vraagt
een mail aan in vier stappen, en PSV Tools zet de briefing als taak in Asana.
Daar pakt de automaat hem op en maakt hij het concept in Maileon, zoals bij
elke andere aanvraag (`docs/maileon-concept.md`). Het eerste onderdeel van de
**Campagne Builder**; later komt hij in het menu onder Marketing > Maken >
Campagne Builder > Mail Briefer.

De opzet staat in FigJam: "Mail Briefer" (vier stappen, met de tools die
erin samenkomen).

De pagina staat bewust niet in het menu. Alles onder `/marnix` (en
`/api/marnix`) is alleen voor admins (`TEST_HREFS` en `TEST_APIS` in
`lib/access.ts`); elke route controleert het nog een keer
(`lib/marnix/toegang.ts`). Geen melding in "Wat is er nieuw" en geen meting
in `EVENTS_PER_TOOL`: dat komt als de tool in het menu gaat.

## De vier stappen

| Stap | Wat je doet | Waar het vandaan komt |
|---|---|---|
| 1. Campagne | Waar gaat de mail over (groot tekstvak), korte naam, exploitatie, opt-in, verzenddatum en tijd, doelgroep | Voorstel van Claude uit de omschrijving (zie hieronder); exploitaties uit het veld "PSV \| Exploitatie" in Asana (33 opties); opt-ins uit de voorkeuren in Maileon; doelgroepen uit de instellingen van Contactdruk |
| | Check op contactdruk, met rustigere dagen in dezelfde week | Contactdruk (zie hieronder) |
| 2. Vormgeving | Template, header, onderwerp, preview-tekst, tekst, knoppen, afsluiting; bij Pre-match een beeld per blok | Template uit Maileon (Saved Templates); header en blokbeelden als eigen beeld; tekst uit de omschrijving met de Mail tekst generator, of zelf |
| 3. Preview | Velden links, voorbeeld rechts; klik in de mail op wat je wilt aanpassen. Links en UTM. Deellink voor een collega | Dezelfde regels als de automaat |
| 4. Briefing versturen | Overzicht, dan de taak in Asana | Asana-testproject, sectie Nieuwe aanvraag |

Een volgende stap kan pas als de vorige compleet is (`ontbreekt` in
`lib/mail-briefer/brief.ts`). Versturen kan niet zolang het voorbeeld punten
onder "Nog nodig" heeft.

## Voorstel uit de omschrijving

In stap 1 vertelt de collega in een groot tekstvak waar de mail over gaat.
Verlaat hij het tekstvak (vanaf 40 tekens, en zolang er nog een veld leeg
is), of klikt hij op de knop, dan stelt Claude voor
(`POST /api/marnix/mail-briefer/voorstel`, `lib/mail-briefer/voorstel.ts`):

- een korte naam (de naam van de taak);
- de exploitatie (meestal één, hooguit drie);
- de opt-in;
- het template.

Claude kiest alleen uit de lijsten die de pagina meestuurt (een `enum` in het
JSON-schema), en mag de opt-in en het template leeg laten als het niet uit de
tekst volgt. Lege velden vult de pagina meteen; staat er al iets anders, dan
komt het voorstel eronder met **Gebruik dit**. Het template volgt het voorstel
tot de collega er zelf een kiest; zonder voorstel volgt het de exploitatie
(`kiesTemplate`). Model: plek `mail-briefer-voorstel` in de Model garden
(standaard Claude Opus 5.5, inspanning laag).

De omschrijving is ook de basis voor de copy in stap 2, en staat in de taak
boven de content brief (zie hieronder).

## Templates uit Maileon

De keuzelijst komt uit **Saved Templates** in Maileon, map **Templates - Mail
Builder** (de map waar de automaat het concept op bouwt), niet uit de lijst van
de Mail Builder. Alleen templates uit de nieuwe editor waarvan de naam bij een
soort hoort die de automaat kan vullen (`templateUitMaileonNaam` in
`lib/asana/brief.ts`, `TE_VULLEN`): alle woorden van de soort staan in de naam,
zonder "TEMPLATE" en "PSV". Staan er meer woorden in, dan is het een
**variant** (`TEMPLATE - Kaartverkoop Vrouwen`): de regels van Kaartverkoop,
op het eigen template in Maileon. Een nieuw template in die map staat zo
vanzelf in de lijst. Wat er wel staat maar niet te vullen is (PSV Play),
noemt de pagina onder de keuzelijst.

In de brief staat de naam uit Maileon (`Template: TEMPLATE - Pre-match - PSV
1`); de automaat herkent die. Lukt de lijst uit Maileon niet, dan kies je uit
de soorten van de automaat (`RESERVE_TEMPLATES`), met een melding.

## Pre-match: een beeld per blok

Pre-match (PSV 1 en Vrouwen) heeft onder de header blokken met elk een beeld,
een titel en tekst. Elk kopje in de tekst met een alinea eronder is een blok,
zoals de automaat het leest. Bij dit template toont stap 2 (en stap 3) per
blok een upload. In het voorbeeld staat een grijs vlak "Beeld blok N" zolang
er geen eigen beeld is; klik erop en je springt naar de upload. Zonder eigen
beeld blijft in Maileon het voorbeeldbeeld van het template staan (een "let
op"). Bij het versturen gaan de beelden als `blok-1.jpg`, `blok-2.jpg`, … naar
de taak; die namen kent de automaat (`lib/asana/beelden.ts`). Hooguit 8 blokken
met een eigen beeld.

## Links en UTM

De UTM-tags zet de automaat er zelf achter, net als de Mail Builder
(`applyUtm`): `utm_source=maileon`, `utm_medium=email` en `utm_campaign` met
de DMID die Asana maakt. Stap 3 laat per knop zien hoe de link getagd wordt.
Andere tags in de link (zoals `utm_content` uit de UTM Builder) blijven staan;
`utm_source`, `utm_medium` en `utm_campaign` in een geplakte link vervangt de
automaat (de pagina waarschuwt). Wie per knop wil meten, maakt de link met de
UTM Builder en plakt hem bij de knop.

## Van briefing naar content brief

De briefer maakt de beschrijving van de taak in het sjabloon dat de
automaat al leest (`leesBrief` in `lib/asana/brief.ts`), met bovenaan één
regel die de automaat ook zonder custom fields leest:

```
MAIL BRIEFER: Exploitatie: TICKETING | Template: TEMPLATE - Kaartverkoop | Aangevraagd via de Mail Briefer in PSV Tools door <naam>

Waar gaat de mail over (van de aanvrager)
<de omschrijving uit stap 1>

💻 CONTENT BRIEF
Datum verzending en tijd / Doelgroepen / Opt-in(s) / Link / URL CTA / Dynamic content? (Nee)
Onderwerp / Snippet / Copy / Footer
```

- **Omschrijving**: boven de content brief, zodat Digital Marketing de vraag
  in de woorden van de aanvrager ziet. De automaat leest de brief pas vanaf
  "CONTENT BRIEF"; staat die term (of "briefing digital") in de omschrijving,
  dan krijgt hij een streepje (`omschrijvingInBrief`). De regel met
  exploitatie en template staat altijd eerst, zodat een "Template:" in de
  omschrijving niets verandert.
- **Taaknaam**: `TEST | <EXPLOITATIE> | <korte naam> | E-mail`. De automaat haalt
  TEST, de exploitatie en "E-mail" eraf voor de naam van de mailing.
- **Deadline**: de verzenddatum en -tijd (`due_at`, Nederlandse tijd).
- **Copy**: de tekst, dan de knoppen als `Button: TEKST: link`, dan de
  afsluiting. Hooguit 2 knoppen; de eerste link is ook de link van de header.
  Zonder knop vraagt de briefer de link van de header. De knoppen staan altijd
  boven de afsluiting: staat die nog onderaan in de tekst ("Tot in De
  Herdgang!" en "PSV"), dan haalt `briefCopy` hem eraf en zet hij hem onder de
  knoppen. De afsluiting herkent hij zoals de automaat (`afsluitingVanaf`):
  vanaf de groet, of een slotzin en/of ondertekening aan het eind. Zo splitst
  de generator ook de tekst en de afsluiting (`splitsAfsluiting`).
- **Footer**: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je
  interesse hebt in <opt-in>". Met de omschrijving uit Maileon als die er is.
- **Geen afmeldregel in de copy**: "Je ontvangt deze e-mail omdat je bent
  aangemeld … Meld je hier af: [[AFMELDLINK]]" staat standaard in de footer van
  elk template. Schrijft de generator hem toch, of plakt iemand hem mee, dan
  haalt de briefer die regels uit de tekst en de afsluiting
  (`zonderAfmeldregel`). Alleen deze vaste zinnen: "Meld je aan" of een
  afmelding voor een evenement blijft staan.
- **Geen DMID**: die maakt Asana later. De melding "Geen DMID gevonden" laat de
  briefer weg.
- **Beelden**: de header als bijlage `header.jpg` (of `.png`), bij Pre-match
  de blokbeelden als `blok-1.jpg`, …; de automaat zet ze in de mail
  (`lib/asana/beelden.ts`). De taak gaat pas naar Nieuwe aanvraag als de
  bijlagen erbij staan.

`lib/mail-briefer/brief.test.ts` bewaakt dat een complete briefing door
`briefNaarMail` komt zonder punten onder "Nog nodig", met het goede template,
de knop, de footer en de link van de header.

## Contactdruk

`GET /api/marnix/mail-briefer/contactdruk?datum=…&doelgroep=…` gebruikt
dezelfde taken uit het productiebord en hetzelfde bewaarde advies als de
pagina Contactdruk (`docs/contactdruk.md`). Een week die daar al geopend is,
kost geen nieuwe vraag aan Claude; anders wordt het advies gemaakt en bewaard
(tot een minuut).

- Het aantal is wat de zwaarst belaste fan uit de gekozen doelgroepen die dag
  krijgt, **met deze mail erbij**. Groen 1, oranje 2, rood 3 of meer
  (`FAN_GRENZEN`).
- Rustigere dagen: hooguit drie dagen in dezelfde week, niet in het verleden,
  met minder mails; dichtbij de gekozen dag eerst. Een wedstrijd die dag staat
  erbij. Klik op een dag om hem te kiezen.
- Alleen een waarschuwing: de collega mag de dag houden.

Logica en tests: `lib/mail-briefer/contactdruk.ts`.

## Het voorbeeld en de deellink

Het voorbeeld (`POST /api/marnix/mail-briefer/voorbeeld`) volgt dezelfde
regels als de automaat (`briefNaarMail`) en maakt de HTML met de generator
van de Mail Builder (`mailUitOpzet`), met de gekozen header en blokbeelden. Het concept in
Maileon komt op het template uit Maileon zelf; de opmaak kan daar iets
anders zijn. De voornaam staat in het voorbeeld als "John".

**Deellink** in plaats van een testmail (PSV Tools verstuurt niets uit
Maileon): `/share/mail/<id>`, zonder login, 60 dagen, net als de
voorbeeldlink van een concept. Opgeslagen als voorbeeld met `tool:
"mail-briefer"` en `mailingId: 0`; alleen zo'n voorbeeld werkt de briefer bij
("Link bijwerken" houdt dezelfde link).

## Header en blokbeelden

Alleen een eigen beeld (FileFlow is eruit, december 2026).
`POST /api/marnix/mail-briefer/beeld` met `bestand` (hooguit 4 MB). Rechtop
gezet, verkleind tot 1200 px breed (twee keer de breedte van een mail), niet
bijgesneden, en op Bunny gezet onder `mail-briefer/<willekeurig>.jpg`. Bij het
versturen haalt de server alleen beelden uit die map terug
(`isBrieferBeeld`). Wat op Bunny staat is openbaar via de link, net als de
beelden van de Mail Builder.

## Copy met de Mail tekst generator

`POST /api/marnix/mail-briefer/copy`: dezelfde copywriter-vaardigheid en
dezelfde controle op het Rood-Witte Boekje als de Mail tekst generator
(`lib/mail-tekst/generator.ts`). De basis is de omschrijving uit stap 1 (als
doel van de mail); exploitatie, doelgroep, naam en verzending gaan ook mee. De
knop en extra input zijn aanvullingen en mogen leeg. De route zegt erbij dat
de afmeldregel al in het template staat.

Kom je in stap 2 met lege velden, dan schrijft de generator meteen en zet hij
de tekst, de afsluiting (`splitsAfsluiting`), de knoppen, het eerste onderwerp
en de eerste preview-tekst in de velden (een keer per omschrijving). Een ander
onderwerp of een andere preview-tekst kiezen wisselt het veld meteen mee.
Bijsturen ("korter") stuurt het gesprek mee. De route meet niets voor de Mail
tekst generator.

## Asana

**Alleen het testproject** "TEST | Mail-automatisering Claude | niet
gebruiken" (`BRIEFER_PROJECT` in `lib/mail-briefer/asana.ts`), net als de
automaat. Volgorde: taak maken, header als bijlage, dan naar Nieuwe aanvraag.
Lukt de bijlage niet, dan staat de taak er toch en zegt de pagina dat je de
header er zelf bij moet zetten.

## Instellen (Vercel)

Niets nieuws: `ASANA_MVA`, `MAILEON_API_KEY`, `ANTHROPIC_API_KEY`,
`BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_API_KEY`, `BUNNY_CDN_URL` en
`BLOB_READ_WRITE_TOKEN` staan er al. Zonder Asana komen de exploitaties uit een
vaste lijst (`STANDAARD_EXPLOITATIES`); zonder Maileon typ je de opt-in zelf en
kies je uit de soorten van de automaat.

## Nog niet getest tegen het echte account

- **Opt-ins uit Maileon**: `GET /contacts/preference_categories` en
  `GET /contacts/preference_categories/{naam}/preferences`, volgens de
  documentatie van Maileon. Geeft Maileon iets anders terug, dan toont de
  pagina een melding en een tekstveld.
- **Templates uit Maileon**: dezelfde lijst als de automaat
  (`GET /media/templates`); welke namen er precies in de map staan, laat de
  eerste keer op de pagina zien.
- **Voorstel en copy met Claude**: getest met nagebootste antwoorden; de eerste
  echte omschrijving laat zien hoe goed de voorstellen zijn.
- **Taak maken en bijlage in Asana**: getest tegen een nagebootste Asana. De
  eerste echte briefing laat zien of het token taken mag maken in het
  testproject.

## Later

Bewust nog niet in deze versie, volgens de afspraken:

- **Productiebord**: tegelijk met de livegang van de automaat. Dan ook de
  velden (Exploitatie, Digital \| Middel, B&D \| Middel, Content Brief), het
  taaksjabloon met de subtaken, wie de aanvrager wordt (volger of toegewezen),
  en de regels van het productiebord nakijken.
- **Teams-bericht** naar Digital Marketing na het versturen
  (`TEAMS_WEBHOOK_DM` bestaat al, `docs/meldingen.md`).
- **Header uit Figma-templates**.
- **Doelgroepen**: de definitieve lijst (nu die van Contactdruk), en "Input
  velden?" uit de schets.
- **Tussentijds opslaan** en verder gaan met een briefing. Nu waarschuwt de
  pagina als je weggaat met een halve briefing.
- **In het menu**: dan een ingang in `lib/tools.ts` en `lib/navigation.ts`
  (groep Campagne Builder onder Marketing), events in `EVENTS_PER_TOOL`, en een
  melding in "Wat is er nieuw".

## Bestanden

| Wat | Waar |
|---|---|
| Pagina | `app/marnix/mail-briefer/page.tsx`, `components/marnix/mail-briefer/` |
| Briefing → content brief, controle, tijd | `lib/mail-briefer/brief.ts` (met tests) |
| Voorbeeld | `lib/mail-briefer/voorbeeld.ts` |
| Contactdruk-check | `lib/mail-briefer/contactdruk.ts` (met tests), `app/api/marnix/mail-briefer/contactdruk/route.ts` |
| Exploitaties, opt-ins en templates | `lib/mail-briefer/opties.ts`, `lib/mail-briefer/templates.ts` (met tests), `app/api/marnix/mail-briefer/opties/route.ts` |
| Voorstel uit de omschrijving | `lib/mail-briefer/voorstel.ts` (met tests), `app/api/marnix/mail-briefer/voorstel/route.ts` |
| Header en blokbeelden | `lib/mail-briefer/header.ts`, `app/api/marnix/mail-briefer/beeld/route.ts` |
| Copy | `app/api/marnix/mail-briefer/copy/route.ts` |
| Taak in Asana | `lib/mail-briefer/asana.ts` (met tests), `app/api/marnix/mail-briefer/versturen/route.ts` |
