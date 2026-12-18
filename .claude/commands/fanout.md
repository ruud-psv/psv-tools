---
description: Werk 2 of 3 taken parallel uit, elk in een eigen worktree en Herdr-tab of -workspace, elk resultaat als PR (alleen lokaal in Herdr: desktop-app of terminal).
argument-hint: taak 1 | taak 2 [| taak 3]
---

Bepaal eerst in welke Herdr je zit:

```bash
if [ -n "${HC_TERMINAL_SOCKET:-}" ]; then echo desktop; elif [ "${HERDR_ENV:-}" = 1 ]; then echo terminal; else echo geen; fi
```

- `desktop` (Herdr-desktop-app): lees `.claude/skills/hc/SKILL.md` en
  `.claude/skills/herdr-app/SKILL.md`, en volg de voorbeelden **Desktop**.
- `terminal` (Herdr in de terminal): lees `.claude/skills/herdr/SKILL.md`, en volg de voorbeelden
  **Terminal**.
- `geen`: zeg in één zin dat `/fanout` alleen lokaal in Herdr werkt, en stop. Probeer geen
  fallback.

De commando's hieronder zijn voorbeelden; de syntax uit de SKILL.md-bestanden is leidend.

Taken: $ARGUMENTS

Splits de taken op `|` en haal witruimte weg. Minder dan 2 taken: vraag om meer of doe het zelf.
Meer dan 3: weiger. Er is reviewcapaciteit voor hooguit 3 PR's tegelijk.

## 1. Main schoon en bijgewerkt

Je moet in de hoofdcheckout op `main` staan, niet in een worktree: `git rev-parse --absolute-git-dir`
is gelijk aan `git rev-parse --path-format=absolute --git-common-dir`.

```bash
git status --porcelain        # moet leeg zijn
git pull --rebase origin main
```

Niet schoon, niet op `main` of een conflict: stop en meld het.

## 2. Worktrees

Per taak: maak een slug (kleine letters, cijfers en `-`, max. 40 tekens, uniek). Bestaat
`agent/<slug>` lokaal of op origin al, of de map: kies een andere slug.

```bash
git worktree add ../psv-tools-worktrees/<slug> -b agent/<slug> origin/main
```

## 3. Agents starten

Maak vooraf `mkdir -p .herdr-tmp/fanout` aan in de hoofdcheckout, en verwijder oude
`.herdr-tmp/fanout/<slug>.md`-bestanden van dezelfde slugs.

Per worktree (absoluut pad: `$(cd ../psv-tools-worktrees/<slug> && pwd)`) start je één agent met de
naam `<slug>`, die in die map werkt, zonder de focus te pakken. Wissel af: taak 1 Claude, taak 2
Codex, taak 3 Claude, tenzij de gebruiker iets anders zegt. Geef elke agent de prompt uit stap 4 en
wacht daar niet op, zodat ze parallel werken.

**Terminal:** maak een workspace en start de agent in de root-pane (pane-ID uit
`.result.root_pane.pane_id` van het create-antwoord), en prompt hem daarna zonder `--wait`.

```bash
herdr workspace create --cwd <pad> --label <slug> --no-focus
herdr agent start <slug> --kind claude --pane <root-pane>
```

**Desktop:** open per taak een nieuwe tab in de huidige space, met de worktree als map, de agent als
`argv` en de prompt als `task` (de eerste opdracht van de agent). Onthoud de terminal-ID uit het
antwoord.

```bash
herdr-app do tab.new --name <slug> --folder <pad> --argv '["claude"]' --task "<prompt>" --focus false
```

Gebruik voor Codex `--argv '["codex","--no-daemon"]'`. Vraagt een agent eerst om een bevestiging (bijv. of je de
map vertrouwt): meld dat de gebruiker die in de tab `<slug>` moet geven.

## 4. Prompt

Gebruik dit, met de taak en paden ingevuld:

> Taak: <taak>
> Lees eerst AGENTS.md. Werk alleen in deze worktree (<pad>, branch agent/<slug>); kom niet aan
> andere mappen of branches. Draai eerst `npm ci`. `npm run build` en `npm test` moeten slagen.
> Commit met een conventional-commitbericht. Push de branch (`git push -u origin agent/<slug>`) en
> maak een PR met `gh pr create`. NOOIT naar main pushen, niet force-pushen, `/ship` niet gebruiken.
> Hoort er een melding in lib/nieuw.ts bij, zet de voorgestelde tekst dan in de PR-beschrijving
> ter goedkeuring. Schrijf als laatste naar <hoofdcheckout>/.herdr-tmp/fanout/<slug>.md: de branch,
> de PR-link, de status (klaar / mislukt + reden) en de uitkomst van build en test.

## 5. Wachten

Wacht op alle agents, met een ruime gezamenlijke timeout van 45 minuten. Een agent is klaar als
`.herdr-tmp/fanout/<slug>.md` bestaat, of als zijn status done/idle is.

- **Terminal:** wacht op de status met `--timeout 2700000` (zie de skill).
- **Desktop:** wacht per agent met `hc wait <terminal> --timeout 600` (één wacht per Bash-aanroep,
  geen lus en geen `sleep`), kijk na elke wacht of de bestanden er zijn en bekijk de status met
  `hc get <terminal>`. Herhaal in nieuwe aanroepen tot de 45 minuten om zijn.

Wordt een agent `blocked` of wacht hij op invoer van de gebruiker: meld welke en waarom (als dat te
zien is), en wacht niet langer op die agent. De gebruiker beslist. Wacht op de rest door.

## 6. Eindrapport

Lees per taak `.herdr-tmp/fanout/<slug>.md` (niet de terminaltekst). Geef per taak: taak, agent
(Claude/Codex), branch, PR-link, status. Merge niets en ruim de worktrees niet op. Noem de
opruimcommando's voor als de PR's gemerged zijn:

```bash
git worktree remove ../psv-tools-worktrees/<slug>
git branch -d agent/<slug>
```

De Herdr-workspaces (terminal) of -tabs (desktop) blijven open; de gebruiker sluit ze zelf.
