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
| 1. Campagne | Titel, exploitatie, verzenddatum en tijd, doelgroep, opt-in | Exploitaties uit het veld "PSV \| Exploitatie" in Asana (33 opties); doelgroepen uit de instellingen van Contactdruk; opt-ins uit de voorkeuren in Maileon |
| | Check op contactdruk, met rustigere dagen in dezelfde week | Contactdruk (zie hieronder) |
| 2. Vormgeving | Template, header, onderwerp, preview-tekst, tekst, knoppen, afsluiting | Template uit de exploitatie (`kiesTemplate`); header uit FileFlow of een eigen beeld; tekst zelf of met de Mail tekst generator |
| 3. Preview | Velden links, voorbeeld rechts; klik in de mail op wat je wilt aanpassen. Deellink voor een collega | Dezelfde regels als de automaat |
| 4. Briefing versturen | Overzicht, dan de taak in Asana | Asana-testproject, sectie Nieuwe aanvraag |

Een volgende stap kan pas als de vorige compleet is (`ontbreekt` in
`lib/mail-briefer/brief.ts`). Versturen kan niet zolang het voorbeeld punten
onder "Nog nodig" heeft.

## Van briefing naar content brief

De briefer maakt de beschrijving van de taak in het sjabloon dat de
automaat al leest (`leesBrief` in `lib/asana/brief.ts`), met bovenaan één
regel die de automaat ook zonder custom fields leest:

```
MAIL BRIEFER: Exploitatie: TICKETING | Template: PSV Kaartverkoop | Aangevraagd via de Mail Briefer in PSV Tools door <naam>

💻 CONTENT BRIEF
Datum verzending en tijd / Doelgroepen / Opt-in(s) / Link / URL CTA / Dynamic content? (Nee)
Onderwerp / Snippet / Copy / Footer
```

- **Taaknaam**: `TEST | <EXPLOITATIE> | <titel> | E-mail`. De automaat haalt
  TEST, de exploitatie en "E-mail" eraf voor de naam van de mailing.
- **Deadline**: de verzenddatum en -tijd (`due_at`, Nederlandse tijd).
- **Copy**: de tekst, dan de knoppen als `Button: TEKST: link`, dan de
  afsluiting. Hooguit 2 knoppen; de eerste link is ook de link van de header.
  Zonder knop vraagt de briefer de link van de header.
- **Footer**: "Je ontvangt deze e-mail omdat je hebt aangegeven dat je
  interesse hebt in <opt-in>". Met de omschrijving uit Maileon als die er is.
- **Geen DMID**: die maakt Asana later. De melding "Geen DMID gevonden" laat de
  briefer weg.
- **Header**: als bijlage `header.jpg` (of `.png`) bij de taak; de automaat
  zet hem in de header (`lib/asana/beelden.ts`). De taak gaat pas naar Nieuwe
  aanvraag als de bijlage erbij staat.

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
van de Mail Builder (`mailUitOpzet`), met de gekozen header. Het concept in
Maileon komt op het template uit Maileon zelf; de opmaak kan daar iets
anders zijn. De voornaam staat in het voorbeeld als "John".

**Deellink** in plaats van een testmail (PSV Tools verstuurt niets uit
Maileon): `/share/mail/<id>`, zonder login, 60 dagen, net als de
voorbeeldlink van een concept. Opgeslagen als voorbeeld met `tool:
"mail-briefer"` en `mailingId: 0`; alleen zo'n voorbeeld werkt de briefer bij
("Link bijwerken" houdt dezelfde link).

## Header

`POST /api/marnix/mail-briefer/header` met `bestand` (hooguit 4 MB) of
`fileflowId`. Rechtop gezet, verkleind tot 1200 px breed (twee keer de
breedte van een mail), niet bijgesneden, en op Bunny gezet onder
`mail-briefer/<willekeurig>.jpg`. Bij het versturen haalt de server alleen
beelden uit die map terug (`isBrieferHeader`). Wat op Bunny staat is openbaar
via de link, net als de beelden van de Mail Builder.

## Copy met de Mail tekst generator

`POST /api/marnix/mail-briefer/copy`: dezelfde copywriter-vaardigheid en
dezelfde controle op het Rood-Witte Boekje als de Mail tekst generator
(`lib/mail-tekst/generator.ts`). Exploitatie, doelgroep, titel en verzending
uit stap 1 gaan vanzelf mee. Je kiest een onderwerp en preview-tekst uit de
voorstellen; **Zet in de velden** zet de tekst, de afsluiting
(`splitsAfsluiting`) en de knoppen in de velden. Bijsturen ("korter") stuurt
het gesprek mee. De route meet niets voor de Mail tekst generator.

## Asana

**Alleen het testproject** "TEST | Mail-automatisering Claude | niet
gebruiken" (`BRIEFER_PROJECT` in `lib/mail-briefer/asana.ts`), net als de
automaat. Volgorde: taak maken, header als bijlage, dan naar Nieuwe aanvraag.
Lukt de bijlage niet, dan staat de taak er toch en zegt de pagina dat je de
header er zelf bij moet zetten.

## Instellen (Vercel)

Niets nieuws: `ASANA_MVA`, `MAILEON_API_KEY`, `ANTHROPIC_API_KEY`,
`FILEFLOW_SECRET`, `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_API_KEY`,
`BUNNY_CDN_URL` en `BLOB_READ_WRITE_TOKEN` staan er al. Zonder Asana komen de
exploitaties uit een vaste lijst (`STANDAARD_EXPLOITATIES`); zonder Maileon
typ je de opt-in zelf.

## Nog niet getest tegen het echte account

- **Opt-ins uit Maileon**: `GET /contacts/preference_categories` en
  `GET /contacts/preference_categories/{naam}/preferences`, volgens de
  documentatie van Maileon. Geeft Maileon iets anders terug, dan toont de
  pagina een melding en een tekstveld.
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
| Exploitaties en opt-ins | `lib/mail-briefer/opties.ts` (met tests), `app/api/marnix/mail-briefer/opties/route.ts` |
| Header | `lib/mail-briefer/header.ts`, `app/api/marnix/mail-briefer/header/route.ts` |
| Copy | `app/api/marnix/mail-briefer/copy/route.ts` |
| Taak in Asana | `lib/mail-briefer/asana.ts` (met tests), `app/api/marnix/mail-briefer/versturen/route.ts` |
