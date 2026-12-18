---
description: Tweede mening van een ander model. Codex reviewt de diff in een Herdr-pane ernaast (alleen lokaal in Herdr: desktop-app of terminal).
---

Bepaal eerst in welke Herdr je zit:

```bash
if [ -n "${HC_TERMINAL_SOCKET:-}" ]; then echo desktop; elif [ "${HERDR_ENV:-}" = 1 ]; then echo terminal; else echo geen; fi
```

- `desktop` (Herdr-desktop-app): lees `.claude/skills/hc/SKILL.md` en
  `.claude/skills/herdr-app/SKILL.md`, en volg de voorbeelden **Desktop**.
- `terminal` (Herdr in de terminal): lees `.claude/skills/herdr/SKILL.md`, en volg de voorbeelden
  **Terminal**.
- `geen`: zeg in één zin dat `/codex-review` alleen lokaal in Herdr werkt, en stop. Probeer geen
  fallback.

De commando's hieronder zijn voorbeelden; de syntax uit de SKILL.md-bestanden is leidend.

## 1. Diff bepalen

```bash
mkdir -p .herdr-tmp
rm -f .herdr-tmp/codex-review.md
git status --short
```

- Zijn er niet-gecommitte wijzigingen: `git diff HEAD > .herdr-tmp/review.diff`. Nieuwe, nog niet
  gevolgde bestanden horen erbij: zet hun paden onderaan het bestand, zodat de reviewer ze ook leest.
- Anders: `git fetch origin main` en `git diff origin/main...HEAD > .herdr-tmp/review.diff`.
- Is de diff leeg: zeg dat er niets te reviewen is, en stop.

## 2. Reviewer starten

Open rechts naast je eigen pane een pane met Codex, zonder de focus te pakken, en geef die de naam
`reviewer`. Bestaat er al een `reviewer` die jij eerder in deze sessie startte, gebruik die dan
opnieuw.

**Terminal:** de nieuwe pane-ID staat in `.result.pane.pane_id`.

```bash
herdr pane split --current --direction right --cwd "$PWD" --no-focus
herdr agent start reviewer --kind codex --pane <nieuwe-pane>
```

**Desktop:** `pane.split` opent een nieuwe pane naast de huidige, met `argv` als programma. Onthoud
de terminal-ID uit het antwoord en geef de terminal een label (bijv. `naam=reviewer`).

```bash
herdr-app do pane.split --direction right --argv '["codex","--no-daemon"]'
hc label <terminal> naam=reviewer
```

Wacht tot Codex klaar is voor invoer met `hc wait <terminal>`, en controleer met `hc read <terminal>`.
Vraagt Codex eerst om een bevestiging, zoals of je de map vertrouwt: laat de gebruiker die geven.

## 3. Prompten en wachten

Stuur de reviewer deze opdracht:

- **Terminal:** `herdr agent prompt reviewer "<opdracht>" --wait --timeout 600000`
- **Desktop:** `hc send --wait --timeout 600 <terminal> "<opdracht>"` (draai dit met een
  Bash-timeout van 600000 ms). Kijk daarna of `.herdr-tmp/codex-review.md` eindigt met `KLAAR`.
  Zo niet en werkt Codex nog: wacht opnieuw met `hc wait <terminal> --timeout 600`, in een nieuwe
  aanroep (geen lus), tot de 10 minuten om zijn.

De opdracht:

> Je bent reviewer. Lees AGENTS.md en de diff in .herdr-tmp/review.diff (en de bestanden die
> erin genoemd worden). Review op bugs, security, edge cases en consistentie met AGENTS.md
> (huisstijl, Wat is er nieuw, gebruik meten, git-regels). Wijzig GEEN code en commit niets.
> Schrijf je bevindingen naar .herdr-tmp/codex-review.md, gesorteerd op ernst (hoog, middel,
> laag), per bevinding: ernst, bestand:regel, wat er mis is, waarom, voorstel. Geen bevindingen?
> Schrijf dat dan expliciet. Sluit af met de regel KLAAR.

Bij een timeout: meld het, laat de pane staan en stop.

## 4. Beoordelen

Lees `.herdr-tmp/codex-review.md` (niet de terminaltekst). Ontbreekt het bestand of de regel
`KLAAR`: meld dat de review niet af is.

Geef de gebruiker per bevinding: de bevinding (kort, met bestand:regel), **eens** of **oneens**, en
een korte reden. Controleer elke bevinding zelf in de code voordat je oordeelt. Vraag welke
bevindingen je moet verwerken. Wijzig niets voordat de gebruiker heeft geantwoord.

## 5. Afsluiten

Laat de reviewer-pane open, zodat de gebruiker kan meelezen. Zeg dat de gebruiker hem zelf kan
sluiten: in de terminalversie met `ctrl+b x`, in de desktop-app via de pane zelf.
