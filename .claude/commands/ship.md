---
description: Build en test, commit en push naar main (productie). Werkt in de cloud en lokaal.
---

Zet de huidige wijzigingen live op `main`. Elke push naar `main` start een
Vercel-productiedeployment. Stop bij elke fout, rapporteer wat er misging en push niets.

## 1. Waar sta je?

```bash
git branch --show-current
git rev-parse --absolute-git-dir
git rev-parse --path-format=absolute --git-common-dir
```

- **Branch `agent/*`, of de twee paden verschillen (dan zit je in een git worktree):** weiger. Zeg
  dat werk vanuit een worktree of `agent/*`-branch via een PR gaat: `git push -u origin <branch>`
  en daarna `gh pr create`. Stop.
- **Geen branch (detached HEAD):** stop en meld het.
- **`main`:** ga door; aan het eind push je met `git push origin main`.
- **Een andere branch** (bijv. de `claude/...`-branch van een cloudsessie): ga door; aan het eind
  push je met `git push origin HEAD:main`.

Zeg in één zin dat dit naar productie gaat (push naar `main` → Vercel-productiedeployment).

## 2. Status

`git status --short`. Staan er bestanden die niet bij deze taak horen (onbekende wijzigingen,
`.env*`, `config/settings.json`, logs, `.herdr-tmp/`), stop dan en vraag de gebruiker wat ermee moet.

## 3. Bijwerken

```bash
git pull --rebase --autostash origin main
```

Bij een conflict: `git rebase --abort` (of het stash-conflict laten staan), stop en rapporteer.

## 4. Build en test

Ontbreekt `node_modules`, draai dan eerst `npm ci`.

```bash
npm run build
npm test
```

Lint wordt overgeslagen: er is geen ESLint-config (`npm run lint` blijft hangen op een interactieve
vraag). Faalt build of test: stop, rapporteer de foutregels en push niets.

## 5. Commit

Controleer met `git status --short` dat de build geen onverwachte bestanden heeft gewijzigd. Stage
alleen de bestanden van deze taak (geen `git add -A`) en commit met een conventional-commitbericht in
het Nederlands, bijv. `feat: export naar Excel in Wachtlijst` of `fix: lege grafiek bij nul verkopen`.
Hoort er een melding in `lib/nieuw.ts` bij (zie "Wat is er nieuw" in AGENTS.md) en is de tekst nog
niet goedgekeurd: stop en leg de tekst eerst voor.

## 6. Push

- Op `main`: `git push origin main`
- Op een andere branch: `git push origin HEAD:main`

Nooit `--force` of `--force-with-lease`. Wordt de push geweigerd omdat `main` intussen verder is:
herhaal stap 3 en 4, en push opnieuw. Push na een rebase je sessiebranch niet opnieuw als dat een
force-push zou vragen.

## 7. Rapport

Kort: commit-hash en -bericht, resultaat van build en test, en dat Vercel nu de productiedeployment bouwt.
