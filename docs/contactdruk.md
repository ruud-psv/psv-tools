# Contactdruk

`/dashboard/contactdruk` (beta, Marketing > Inzichten). De hoofdvraag: **hoeveel mails krijgt één fan per dag?**
De pagina haalt per week de hoofdtaken uit het Asana-productiebord, laat Claude per taak de doelgroep bepalen en
zet dat in een overzicht per doelgroep per dag, naast de wedstrijden.

## Wat je ziet

1. **Mails per fan per dag**: rijen = doelgroepen (uit de instellingen), kolommen = de zeven dagen. In elke cel
   hoeveel mails een fan uit die doelgroep die dag krijgt: groen 1, oranje 2, rood 3 of meer (`FAN_GRENZEN` in
   `lib/contactdruk/per-fan.ts`). Bovenaan de **wedstrijden** van PSV 1, Jong PSV en PSV Vrouwen, onderaan de
   **zwaarst belaste fan** per dag. Klik op een getal voor de mails erachter. Met **Met voorstel** zie je de week
   na de voorgestelde verschuivingen.
2. **Advies**: samenvatting, voorstel om te verschuiven (alleen mails die niet vastliggen, binnen de week) en
   overlap (mails die bij dezelfde fans dicht op elkaar vallen).
3. **Alle taken per dag**: de volledige titels, met de doelgroepen eronder. Taken die geen direct contact zijn
   (landingspagina, interne taak) staan grijs onderaan en tellen niet mee. Een slotje = de dag ligt vast.

Alleen direct contact telt: mails, pushberichten en pop-ups. Taken met "Paid Social" in de naam staan er helemaal
niet in (aan te passen in de instellingen). Subtaken tellen niet; alleen hoofdtaken.

Het is een schatting op basis van de briefings, geen telling van echte ontvangers. Er verandert niets in Asana.

## Werkwijze: een vaardigheid

Hoe Claude de taken leest (wat is direct contact, hoe bepaal je de doelgroep, wanneer ligt een dag vast, hoe kies je
verschuivingen) is een gewone vaardigheid in **Beheer > Assistent**: **Contactdruk-advies**, met koppeling
**Asana-productiebord** en Assistent op **Niet**. Zie je steeds dezelfde fout in het advies, schrijf het daar bij.

Het advies volgt alle vaardigheden die aan staan en aan het Asana-productiebord hangen (meer dan één: na elkaar, met
hun naam erboven). Staat er geen (verwijderd of uit), dan geldt de standaard `STANDAARD_WERKWIJZE` in
`lib/contactdruk/instellingen.ts`. De vaardigheid staat er vanzelf in (`lib/assistent/standaard.ts`); een eigen
werkwijze uit het vroegere tabblad Vaardigheden wordt daarbij één keer overgenomen. Het antwoordformaat ligt vast in
de code.

## Instellingen op de pagina

Admins zien op Contactdruk de knop **Instellingen**:

- **Doelgroepen**: `Naam: uitleg` per regel. Dit zijn de rijen van het overzicht; Claude kiest alleen uit deze namen.
- **Niet meetellen**: stukjes titel waardoor een taak helemaal wegvalt (standaard `Paid Social`).
- **Wedstrijdagenda's**: per ploeg de .ics-link voor het wedstrijdprogramma (zie Wedstrijden).

Zonder aanpassing geldt de standaard uit `lib/contactdruk/instellingen.ts`; **Terug naar standaard** zet hem terug.
Opgeslagen in Vercel Blob (`beheer/contactdruk-vaardigheid.json`, de naam is van vroeger).

## Advies bewaren

Het advies start vanzelf als je een week opent. Het wordt bewaard in Vercel Blob
(`contactdruk/advies/<maandag>/<hash>.json`), per versie van de invoer: zelfde taken (naam, dag, briefing),
wedstrijden, werkwijze, doelgroepen en model geven hetzelfde bestand, dus geen nieuwe aanroep. Verandert er iets, dan komt er
vanzelf een nieuw advies. **Opnieuw analyseren** maakt altijd een nieuw advies.

## Wedstrijden

Twee bronnen, samengevoegd per ploeg per dag (`voegSamen` in `lib/contactdruk/agenda.ts`):

1. **Agenda's (.ics) per ploeg**, thuis én uit, ook beker en Europees. De links staan in de instellingen
   (**Wedstrijdagenda's**, `PSV 1: link` per regel). Standaard de agenda's van FotMob (PSV 8640, Jong PSV 455494,
   PSV Vrouwen 856501). Die standaardlinks zijn niet getest vanuit de ontwikkelomgeving: komt er voor een ploeg niets
   binnen, open dan de teampagina op FotMob, kies **Synchroniseren naar kalender**, kopieer de ICS-link en plak die in
   de instellingen. Een agenda wordt een uur per serverinstantie bewaard; een agenda die faalt wordt gelogd
   (`[contactdruk] agenda … niet te lezen`) en overgeslagen.
2. **Ringside** (`readKnownProducts()`, de ticketverkoop) als aanvulling: vooral thuiswedstrijden.

## Techniek

- `lib/asana/kalender.ts`: leest alleen. Zoekt via `/workspaces/{ws}/tasks/search` op vervaldatum met
  `is_subtask=false` (ook afgeronde taken); zonder Premium (402) alle taken van het project, zonder subtaken.
- `lib/contactdruk/advies.ts`: prompt (werkwijze uit de gekoppelde vaardigheid, `werkwijzeUit` + doelgroepen + vast formaat), JSON-schema met de
  doelgroepen als enum, en `leesAdvies` dat alleen bekende taken, doelgroepen en geldige verschuivingen overhoudt.
- `lib/contactdruk/per-fan.ts`: de matrix, puur (ook in de browser).
- `lib/contactdruk/agenda.ts` (ICS lezen), `week.ts`, `wedstrijden.ts` (Ringside), `instellingen.ts`, `instellingen-store.ts`, `advies-cache.ts`.
- `GET /api/contactdruk?week=`, `POST /api/contactdruk/advies { week, opnieuw? }`, `GET|PUT|DELETE /api/beheer/contactdruk` (instellingen, alleen admins).
- Model: plek **Contactdruk-advies** in Beheer > Model garden (standaard Claude Sonnet 5.5, effort medium).

## Instellen (Vercel)

| Variabele | Wat |
|---|---|
| `ASANA_MVA` | Het token voor Asana. De eigenaar moet lid zijn van het productiebord. |
| `ASANA_PRODUCTIEBORD` | De project-ID: het getal na `/project/` in de Asana-link. |
| `ANTHROPIC_API_KEY`, `BLOB_READ_WRITE_TOKEN` | Staan er al. |
