# PSV Tools — werkafspraken voor agents

Dit bestand lezen Claude Code én Codex. Claude-specifieke aanvullingen staan in `CLAUDE.md`.

## Project

PSV Tools zijn de interne tools van PSV op https://tools.psv.nl: dashboards (ticketing, fans,
web-verkeer, PSV Play, paid ads), generators (copy, mail, rapportage, groepsfoto, kleurplaat),
een assistent met Claude, beheer en meldingen. Inloggen gaat via SAML; deellinks onder `/share/`.

- **Stack:** Next.js 15 (App Router) met React 19 en TypeScript, Tailwind 3 met `@psv/branding`,
  gehost op Vercel (Blob voor opslag, crons in `vercel.json`). Anthropic SDK en MCP SDK.
- **Mappen:**
  - `app/` — pagina's; `app/dashboard/<tool>` per tool, `app/api/<tool>` de API-routes,
    `app/share/` deellinks zonder login. `middleware.ts` regelt sessie en toegang.
  - `components/` — React-componenten (`components/ui` = basiscomponenten).
  - `lib/` — logica per tool; tests (`*.test.ts`) staan naast de code.
  - `docs/` — documentatie per tool. Lees het document van de tool waar je aan werkt.
  - `packages/` — `psv-branding` (huisstijl) en edge-scripts voor Bunny (`groepsfoto-edge`, `fotomoment-edge`).
  - `scripts/` — hulpscripts (o.a. `kopieer-ocr.mjs`, dat vóór dev en build draait).
  - `public/icons/psv/` — PSV-iconen.
- **Secrets:** API-keys staan in Vercel en lokaal in `.env*` en `config/settings.json`. Nooit lezen
  of committen.

## Omgevingen

1. **Cloud** — Claude Code-sessie in de Claude-app. Verse checkout per sessie op een eigen branch
   (`claude/...`), geen Herdr, geen Codex, geen Vercel-secrets. Draai eerst `npm ci`.
2. **Lokaal, Herdr-desktop-app** (de standaard) — op de Mac, met Claude Code en Codex naast
   elkaar. De app draait op herdr-core. Je herkent hem aan `HC_TERMINAL_SOCKET`; besturen gaat
   met `hc` en `herdr-app`.
3. **Lokaal, Herdr in de terminal** — `herdr` gestart in een terminal. Je herkent het aan
   `HERDR_ENV=1`; besturen gaat met `herdr`.

De twee Herdr-varianten zijn aparte programma's: ze delen geen panes of agents, en `herdr`
werkt niet in de desktop-app (en andersom). Check zo waar je zit:

```bash
if [ -n "${HC_TERMINAL_SOCKET:-}" ]; then echo desktop; elif [ "${HERDR_ENV:-}" = 1 ]; then echo terminal; else echo geen; fi
```

Bij `geen` werk je gewoon zoals normaal. Sla dan de sectie "Werken in Herdr" over en noem Herdr
niet tegen de gebruiker, behalve als die zelf `/codex-review` of `/fanout` aanroept.

## Commando's

| Wat | Commando | Opmerking |
|---|---|---|
| Install | `npm ci` | Volgt `package-lock.json`. |
| Dev | `npm run dev` | http://localhost:3000 (bezet: Next kiest de volgende vrije poort en meldt die). Klaar als `✓ Ready in` verschijnt. |
| Build | `npm run build` | Inclusief typecheck. Werkt zonder `.env`. |
| Test | `npm test` | `node --test` op `lib/**/*.test.ts` en de edge-packages. |
| Lint | — | `npm run lint` niet gebruiken: er is geen ESLint-config, `next lint` blijft hangen op een interactieve vraag. |
| Edge-scripts | `npm run edge:check`, `npm run edge:build`, `npm run edge:build:fotomoment` | Alleen bij wijzigingen in `packages/*-edge`. |

## Git

- Begin elke sessie met `git pull --rebase origin main`.
- `main` = productie: elke push naar `main` start een Vercel-productiedeployment. Andere branches
  krijgen een preview-deployment.
- **Solo-sessie in de hoofdcheckout (lokaal, op `main`):** na een geslaagde `npm run build` en
  `npm test` mag je naar `main` pushen.
- **Cloudsessie:** commit en push naar je sessiebranch. Naar productie alleen met `/ship` of als de
  gebruiker er expliciet om vraagt (`git push origin HEAD:main`).
- **Git worktree of branch `agent/*`:** NOOIT naar `main` pushen. Push de branch en maak een PR met
  `gh pr create`; Vercel maakt dan een preview-deployment.
  Worktree herkennen: `git rev-parse --absolute-git-dir` verschilt van
  `git rev-parse --path-format=absolute --git-common-dir`.
- Nooit force-pushen (ook geen `--force-with-lease`). Is een branch al gepusht, haal `main` dan
  binnen met `git pull origin main` (merge) in plaats van te rebasen.
- Nooit `.env*`, `config/settings.json` of andere secrets committen.
- Commitberichten volgens conventional commits (`feat:`, `fix:`, `chore:`, `docs:` …), in het Nederlands.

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

## Werken in Herdr

Deze sectie geldt alleen als de check hierboven `desktop` of `terminal` geeft.

Lees eerst de handleiding van jouw variant. Daarin staat de exacte syntax van de geïnstalleerde
versie, en die gaat vóór de voorbeelden elders (ook in `.claude/commands/`). Ontbreekt een bestand,
laat de gebruiker dan `scripts/herdr-setup.sh` draaien.

| | Desktop-app (`desktop`) | Terminal (`terminal`) |
|---|---|---|
| Handleiding | `.claude/skills/hc/SKILL.md` en `.claude/skills/herdr-app/SKILL.md` | `.claude/skills/herdr/SKILL.md` |
| Programma's | `hc` (terminals en agents starten, lezen, tekst sturen, wachten), `herdr-app` (venster: panes, tabs, spaces) | `herdr` |
| Zonder focus | `focus: false` waar de actie dat kent (bijv. `tab.new`) | `--no-focus` |

Regels voor beide:

- Pak de focus van de gebruiker niet af.
- Sluit of stop alleen panes, tabs en terminals die je zelf hebt aangemaakt. Sluiten in de
  desktop-app stopt ook de terminals erin.
- Geef agents en terminals die je start een herkenbare naam of label (bijv. `reviewer`, of de
  slug van de taak).
- Gebruik bij wachten altijd een timeout.
- Wissel met andere agents uit via bestanden in `.herdr-tmp/` (staat in `.gitignore`), niet door
  terminaltekst te parsen. Wacht bij voorkeur tot zo'n bestand er is.
- Zit je niet in Herdr en vraagt de taak erom: zeg dat de taak in Herdr gestart moet worden, en
  gebruik de fallback die het command beschrijft (als het die heeft).
