---
description: Tweede mening van een ander model. Codex reviewt de diff in een Herdr-pane ernaast (alleen lokaal in Herdr).
---

Check `HERDR_ENV=1` en lees `.claude/skills/herdr/SKILL.md`. De herdr-commando's hieronder zijn
voorbeelden; de syntax uit SKILL.md is leidend.

Is `HERDR_ENV` niet `1` (`echo "${HERDR_ENV:-}"`): zeg in één zin dat `/codex-review` alleen
lokaal in Herdr werkt, en stop. Probeer geen fallback.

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

Split je eigen pane (`--current`) naar rechts zonder focus en start daarin Codex met de naam
`reviewer`. De nieuwe pane-ID staat in `.result.pane.pane_id`. Bijvoorbeeld:

```bash
herdr pane split --current --direction right --cwd "$PWD" --no-focus
herdr agent start reviewer --kind codex --pane <nieuwe-pane>
```

Bestaat er al een agent `reviewer` die jij eerder in deze sessie startte, gebruik die dan opnieuw.

## 3. Prompten en wachten

Bijvoorbeeld `herdr agent prompt reviewer "<opdracht>" --wait --timeout 600000`, met als opdracht:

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

Laat de reviewer-pane open, zodat de gebruiker kan meelezen. Zeg dat de gebruiker hem met
`ctrl+b x` kan sluiten.
