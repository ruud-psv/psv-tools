---
description: Start de dev-server (in Herdr als sidecar-pane), test de belangrijkste routes met curl en lees het serverlog.
---

Bepaal eerst in welke Herdr je zit:

```bash
if [ -n "${HC_TERMINAL_SOCKET:-}" ]; then echo desktop; elif [ "${HERDR_ENV:-}" = 1 ]; then echo terminal; else echo geen; fi
```

- `desktop`: lees `.claude/skills/hc/SKILL.md` en `.claude/skills/herdr-app/SKILL.md`, en volg
  "Met Herdr-desktop-app".
- `terminal`: lees `.claude/skills/herdr/SKILL.md`, en volg "Met Herdr in de terminal".
- `geen`: volg "Zonder Herdr" en noem Herdr niet.

De syntax in de SKILL.md-bestanden gaat vóór de voorbeelden hieronder.

Ontbreekt `node_modules`, draai dan eerst `npm ci`. De dev-server is klaar als `✓ Ready in` in de
output staat; de URL staat op de regel `- Local:` (meestal http://localhost:3000).

## Met Herdr-desktop-app (`desktop`)

1. Zoek een draaiende dev-server-terminal (bijv. `hc ls --json` of `hc ls --label naam=dev-server`: een terminal met label
   `naam=dev-server` of die `npm run dev` draait). Gebruik die als hij er is.
2. Zo niet: open een pane onder je eigen pane die meteen de dev-server start, zonder de focus te
   pakken, in de map van de repo. Onthoud de terminal-ID uit het antwoord en geef hem het label
   `naam=dev-server`:
   ```bash
   herdr-app do terminal.open --place down --folder "$PWD" --argv '["npm","run","dev"]'
   hc label <dev-terminal> naam=dev-server
   ```
3. Wacht maximaal 120 s op de ready-tekst: `hc wait <dev-terminal> --output "Ready in" --timeout 120`.
   Die ziet alleen output van na de start van de wacht; staat `Ready in` al in
   `hc read <dev-terminal> --lines 50`, dan is hij klaar. Timeout: rapporteer het scherm en stop.
4. Doe de checks hieronder. Lees de laatste ~100 regels: `hc read <dev-terminal> --lines 100`.
5. Laat de server en de pane draaien.

## Met Herdr in de terminal (`terminal`)

1. Zoek een draaiende dev-server-pane (bijv. `herdr pane list`; een pane die `npm run dev` draait
   of die je eerder `dev-server` noemde). Gebruik die als hij er is.
2. Zo niet: split een pane onder je eigen pane zonder focus
   (bijv. `herdr pane split --current --direction down --cwd "$PWD" --no-focus`; de nieuwe
   pane-ID staat in `.result.pane.pane_id`), geef hem de naam `dev-server`
   (`herdr pane rename <dev-pane> dev-server`), en start daarin `npm run dev`
   (`herdr pane run <dev-pane> "npm run dev"`).
3. Wacht op de ready-tekst, bijv. `herdr pane wait-output <dev-pane> --match "Ready in" --timeout 120000`.
   Timeout: rapporteer de laatste output van de pane en stop.
4. Doe de checks hieronder. Lees de laatste ~100 regels output van de pane.
5. Laat de server en de pane draaien.

## Zonder Herdr

1. Draait er al een server op de poort (`curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/login`
   geeft een code)? Gebruik die, start niets en stop hem straks ook niet. Het log heb je dan niet;
   meld dat.
2. Anders: start de server op de achtergrond met output naar `.herdr-tmp/dev.log`:
   ```bash
   mkdir -p .herdr-tmp
   nohup npm run dev > .herdr-tmp/dev.log 2>&1 &
   echo $! > .herdr-tmp/dev.pid
   ```
3. Wacht maximaal 120 s op de ready-tekst:
   ```bash
   for i in $(seq 1 60); do grep -q "Ready in" .herdr-tmp/dev.log && break; sleep 2; done
   grep -m1 -oE 'http://localhost:[0-9]+' .herdr-tmp/dev.log
   ```
   Niet klaar na 120 s: lees het log, rapporteer, en stop het proces (stap 6).
4. Doe de checks hieronder.
5. Lees de laatste ~100 regels: `tail -n 100 .herdr-tmp/dev.log`.
6. Stop de server die je zelf startte (npm start `next dev` als kindproces):
   ```bash
   pkill -TERM -P "$(cat .herdr-tmp/dev.pid)"; kill "$(cat .herdr-tmp/dev.pid)" 2>/dev/null; rm -f .herdr-tmp/dev.pid
   ```

## Checks (beide varianten)

Gebruik de URL uit de output. De eerste aanvraag per route compileert eerst, dus geef curl ruim
tijd: `curl -s -o /dev/null -w '%{http_code}' --max-time 120 <url><pad>`.

Zonder sessie verwacht je:

| Pad | Verwacht |
|---|---|
| `/login` | 200 |
| `/` | 307 (naar `/login`) |
| `/dashboard` | 307 (naar `/login`) |
| `/api/users` | 401 |
| `/share/dm` | 200 |

Voeg de routes toe die de huidige wijzigingen raken (`git diff --name-only origin/main...HEAD` plus
`git status --short`): een pagina in `app/dashboard/<tool>` → `/dashboard/<tool>` (307 zonder
sessie); een route in `app/api/<pad>/route.ts` → `/api/<pad>` (401, 403 of 405 is prima).

Fout = elke 5xx, of een regel met `⨯`, `Error` of `Unhandled` in het log. Waarschuwingen
(bijv. Browserslist) noem je kort. Ontbrekende env vars (geen Vercel-secrets in de cloud of zonder
`.env.local`) meld je apart: dat is geen bug in de code.

## Rapport

Kort: welke routes werken (pad + code), wat faalt met de bijbehorende logregels, en of de server
nog draait (Herdr: ja, in de pane `dev-server`; zonder Herdr: gestopt, tenzij hij al draaide).
