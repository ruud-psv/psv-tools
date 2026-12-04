# Contactdruk

`/dashboard/contactdruk` (beta, Marketing > Inzichten): de e-mails uit het Asana-productiebord in een
maandkalender, op de dag van hun vervaldatum, met de volledige taaknaam. Zo zie je op welke dagen fans
veel mails krijgen, zonder elke taak in Asana te openen.

## Wat je ziet

- **Samenvatting:** totaal aantal mails in de maand, gemiddelde per dag, drukste dag, aantal drukke dagen,
  en een staafje per dag.
- **Kalender:** per dag alle mails, met tijdstip, eigenaar en een vinkje als de taak is afgerond. Rechts het
  weektotaal. Afgeronde taken tellen mee: afgerond betekent dat de briefing klaar is, niet dat de mail niet
  verstuurd wordt.
- **Lijst:** dezelfde mails per dag onder elkaar, met de custom fields.
- **Kleur op:** het onderwerp (het deel van de taaknaam voor de eerste `|`, zoals `MKT` of `MIJN PSV+`), of een
  keuzeveld uit Asana met de kleuren van Asana.
- **Druk:** groen tot 2 mails op een dag, oranje vanaf 3, rood vanaf 5 (`DRUK_GRENZEN` in `lib/asana/kalender.ts`).

## Techniek

- `lib/asana/kalender.ts`: leest alleen, schrijft niets naar Asana. Zoekt via
  `/workspaces/{ws}/tasks/search` op vervaldatum (ook afgeronde taken). Zonder Asana Premium (402) valt hij
  terug op alle taken van het project.
- `app/api/contactdruk/route.ts`: `?maand=JJJJ-MM`, voor wie de pagina mag zien.
- De schrijvende Asana-client (`lib/asana/client.ts`) blijft beperkt tot het testproject.

## Instellen (Vercel)

| Variabele | Wat |
|---|---|
| `ASANA_MVA` | Het token dat er al is voor de mailflow. De eigenaar moet lid zijn van het productiebord. |
| `ASANA_PRODUCTIEBORD` | De project-ID van het productiebord: het getal in de Asana-link, `app.asana.com/0/<ID>/...` (of `.../project/<ID>/...`). |
