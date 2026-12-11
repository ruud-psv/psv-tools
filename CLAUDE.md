## PSV Huisstijl

Dit project volgt de PSV huisstijl. Het pakket `@psv/branding` is geinstalleerd.

### Design bronnen

- Design tokens (CSS): `node_modules/@psv/branding/css/tokens.css`
- Component classes: `node_modules/@psv/branding/css/components.css`
- Font declaraties: `node_modules/@psv/branding/css/fonts.css`
- JSON tokens: `node_modules/@psv/branding/tokens/tokens.json`
- SCSS variabelen: `node_modules/@psv/branding/scss/_tokens.scss`

### Fonts

- `psv-condensed` (Bold 700) — koppen, knoppen, labels (`font-heading`)
- `psv-sans` (Regular 400, Bold 700) — alleen kopteksten die niet PSV Condensed zijn (`font-sans`)
- `psv-text` (Regular 400, Bold 700) — alle bodytekst, de standaard op `body` (`font-text`)

### Kleuren

- Primair: `#e82026` (PSV rood)
- Secundair: `#c00d0d` (donker rood)
- Goud: `#bb9753`
- Neutral dark: `#09101d`
- Grijs schaal: `#333` - `#eee`
- Status: success `#287d3c`, warning `#b95000`, error `#da1414`, info `#2e5aac`

### PSV Component Classes

Beschikbaar via `globals.css` (in `@layer components`):

| Component | Classes |
|---|---|
| **Typografie** | `.lead`, `.label`, `.branding-display` |
| **Knoppen** | `.btn`, `.btn--medium`, `.btn--secondary`, `.btn--outlined`, `.btn--ghost`, `.btn--skewed`, `.btn--white` |
| **Tags** | `.tag`, `.tag--black`, `.tag--gold`, `.tag--outlined` |
| **Kaarten** | `.card__image`, `.card__body`, `.card__title`, `.card__meta`, `.card--overlay`, `.card--list`, `.card__title-highlight` |
| **Wedstrijd** | `.match-card`, `.match-card__score`, `.match-card__teams`, `.match-card__team`, `.match-card__meta` |
| **Accordeon** | `details.accordion`, `.accordion__content` |
| **Formulieren** | `.form-group`, `.form-label`, `.form-hint`, `.form-error` |
| **Alerts** | `.alert`, `.alert--success`, `.alert--warning`, `.alert--error`, `.alert--info` |
| **Hero/Banner** | `.hero`, `.hero--red`, `.hero__title`, `.hero__content`, `.hero__bg`, `.hero__tag` |
| **Secties** | `.section`, `.section--white`, `.section--gray`, `.section--red`, `.section--black`, `.section--accent`, `.section__title` |
| **Grid** | `.grid-2`, `.grid-3`, `.grid-4` (responsive) |

### PSV Iconen

531 SVG iconen beschikbaar in `/public/icons/psv/` in drie kleurvarianten:

```
/public/icons/psv/
├── BLACK/          # Zwarte iconen (4px stroke)
│   └── 2px/        # Zwarte iconen (2px stroke)
├── RED/            # Rode iconen (4px stroke)
│   └── 2px/        # Rode iconen (2px stroke)
└── WHITE/          # Witte iconen (4px stroke)
    └── 2px/        # Witte iconen (2px stroke)
```

Gebruik in componenten:
```tsx
<img src="/icons/psv/RED/ICON_PSV_red_arrow_right.svg" alt="" />
```

### Regels

- Bij alle UI-wijzigingen: gebruik de PSV design tokens en component classes
- Koppen (h1-h4): `font-heading` + `uppercase`
- Labels: `font-heading` + `uppercase` + `tracking-wide`
- Knoppen: `font-heading` + `uppercase` + `tracking-wide`
- Geen hardcoded kleuren — gebruik Tailwind tokens of CSS custom properties
- Sidebar: donker thema (neutralDark achtergrond), alle teksten in `font-text` (PSV Text)
- Alleen PSV Condensed (`font-heading`) mag in hoofdletters (`uppercase`); tekst in PSV Sans of PSV Text nooit in all caps

## Wat is er nieuw

- Merkt een gebruiker iets van een wijziging (nieuwe tool, nieuwe functie, iets wat duidelijk beter werkt)? Voeg dan in dezelfde wijziging een melding toe bovenaan `NIEUW` in `lib/nieuw.ts`
- Volg de schrijfregels in `docs/wat-is-er-nieuw.md`: gewone taal, "je", geen jargon, maximaal twee zinnen, wat kun je nu en waarom is dat handig
- Leg de tekst van de melding voor ter goedkeuring voordat de wijziging live gaat
- Geen melding voor bugfixes en onderhoud waar gebruikers niets van merken

## Gebruik meten

- Paginaweergaven onder `/dashboard` worden vanzelf gemeten; daar hoef je niets voor te doen
- Nieuwe tool? Zet hem in dezelfde wijziging in `EVENTS_PER_TOOL` in `lib/gebruik/events.ts` met de events die hij verstuurt (wat iemand in de tool maakt, genereert, downloadt, kopieert of deelt), en verstuur die: liefst `trackServer(req, naam, { tool })` in de API-route na het gelukte werk, anders `track(naam)` in de browser
- Nieuwe handeling in een bestaande tool die ertoe doet? Meet hem ook, en zet hem bij de tool in `EVENTS_PER_TOOL`
- Gebruik eerst een bestaand event (`export_gedownload`, `link_gekopieerd`, `vraag_beantwoord`, …); een nieuw event krijgt in `EVENTS` een `label` in gewone taal (dat ziet Beheer) en een omschrijving. Naam: object + voltooid deelwoord, Nederlands, snake_case, zonder de tool erin
- Nooit vrije tekst, namen of e-mailadressen in events: eigenschappen alleen met vaste waarden uit de lijst
- Geen overzicht per persoon bouwen; alleen totalen (privacy, zie `docs/gebruik.md`)
- De cijfers zijn alleen voor admins (Beheer > Gebruik); geen melding in Wat is er nieuw over het meten zelf
- `lib/gebruik/events.test.ts` faalt als een tool geen events heeft of een event nergens wordt verstuurd
