@AGENTS.md

# Aanvullingen voor Claude Code

De gedeelde regels (project, commando's, git, huisstijl, Wat is er nieuw, gebruik meten, Herdr)
staan in `AGENTS.md` hierboven; dat bestand leest Codex ook. Hier alleen wat voor Claude Code geldt.

## Commands (`.claude/commands/`)

| Command | Wat | Waar |
|---|---|---|
| `/ship` | Rebase op `origin/main`, build + test, commit en push naar `main` (productie). Weigert in een worktree of op `agent/*`. | Cloud en lokaal |
| `/dev-check` | Dev-server starten, belangrijkste routes met curl testen en het serverlog lezen. | Cloud en lokaal (in Herdr als sidecar-pane) |
| `/codex-review` | Tweede mening: Codex reviewt de diff in een pane ernaast. | Alleen lokaal in Herdr |
| `/fanout taak 1 \| taak 2 [\| taak 3]` | 2 of 3 taken parallel, elk in een eigen worktree en Herdr-workspace, elk resultaat als PR. | Alleen lokaal in Herdr |

## Subagents en Herdr-agents

- Subagents van Claude Code (de Agent-tool) draaien binnen deze sessie. Ze hebben geen eigen
  Herdr-pane, zijn in Herdr niet te zien en weten niets van Herdr-agents.
- Herdr-agents (gestart met `herdr agent start`, zoals de Codex-reviewer of de agents van
  `/fanout`) zijn aparte processen in eigen panes of workspaces. Ze communiceren via bestanden in
  `.herdr-tmp/`, niet via de Agent-tool of `SendMessage`.
- Gebruik subagents voor zoek- en leeswerk binnen één taak, en Herdr-agents alleen via
  `/codex-review` en `/fanout`.

## Permissions

`.claude/settings.json` staat git pull/push/worktree, `gh pr`, `herdr` en de npm-scripts voor
install, build, test en dev toe, en blokkeert force-push en het lezen van `.env*`.
