# Contactdruk

`/dashboard/contactdruk` (beta, Marketing > Inzichten): per week de e-mails uit het Asana-productiebord, per
dag onder elkaar met de volledige taaknaam. Daarbovenop een advies van Claude over overlap in doelgroep en een
betere verdeling over de week.

## Wat je ziet

- **De week:** zeven kolommen (maandag tot en met zondag) met per dag de volledige titels en het aantal mails.
  Groen tot 2 mails, oranje vanaf 3, rood vanaf 5 (`DRUK_GRENZEN` in `lib/asana/kalender.ts`). Afgeronde taken
  tellen mee: afgerond betekent dat de briefing klaar is, niet dat de mail niet verstuurd wordt.
- **Klik op een mail** voor de briefing en de link naar Asana.
- **Advies voor deze week** (op verzoek, knop **Analyseer de doelgroepen**): Claude leest per mail de titel, de
  custom fields en de briefing en geeft terug:
  - per mail een geschatte **doelgroep**, met zekerheid (`(?)` = afgeleid uit de titel) en of de dag **vastligt**
    (slotje: wedstrijd, verkoopstart, deadline, automatische mail);
  - **overlap**: mails die waarschijnlijk bij dezelfde fans op dezelfde of opeenvolgende dagen landen;
  - **verschuivingen**: welke mail naar welke dag in dezelfde week, met reden. Met **Voorstel** zie je de week
    zoals hij er na de verschuivingen uitziet (verplaatst = rode stippellijn, doorgestreept = weg).
- Het advies is een schatting op basis van de briefings, geen telling van echte ontvangers. Er verandert niets in Asana.

## Techniek

- `lib/asana/kalender.ts`: leest alleen. Zoekt via `/workspaces/{ws}/tasks/search` op vervaldatum (ook afgeronde
  taken). Zonder Asana Premium (402) valt hij terug op alle taken van het project. Briefings worden ingekort tot
  2.500 tekens.
- `lib/contactdruk/advies.ts`: de prompt, het JSON-schema en de controle van het antwoord (`leesAdvies` houdt
  alleen bekende mails, dagen binnen de week en geen verschuiving van een vaste mail over).
- `lib/contactdruk/week.ts`: taken van een week ophalen, gedeeld door beide routes.
- `GET /api/contactdruk?week=JJJJ-MM-DD` en `POST /api/contactdruk/advies { week }`, voor wie de pagina mag zien.
  Het advies haalt de taken zelf opnieuw op; de pagina stuurt alleen de week.
- Model: plek **Contactdruk-advies** in Beheer > Model garden (standaard Claude Sonnet 5.5, effort medium).
- De schrijvende Asana-client (`lib/asana/client.ts`) blijft beperkt tot het testproject.

## Instellen (Vercel)

| Variabele | Wat |
|---|---|
| `ASANA_MVA` | Het token dat er al is voor de mailflow. De eigenaar moet lid zijn van het productiebord. |
| `ASANA_PRODUCTIEBORD` | De project-ID van het productiebord: het getal in de Asana-link, `app.asana.com/0/<ID>/...` (of `.../project/<ID>/...`). |
| `ANTHROPIC_API_KEY` | Staat er al voor de andere AI-functies. |
