#!/usr/bin/env bash
# Richt deze repo lokaal in voor Claude Code en Codex in Herdr.
# Veilig om vaker te draaien. Draai opnieuw na elke Herdr-upgrade.
#
#   ./scripts/herdr-setup.sh

set -u

cd "$(dirname "$0")/.." || exit 1
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$ROOT" || exit 1

ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
fout() { printf '  \033[31m✗\033[0m %s\n' "$1"; FOUTEN=$((FOUTEN + 1)); }
kop()  { printf '\n\033[1m%s\033[0m\n' "$1"; }
FOUTEN=0

kop "1. Programma's op PATH"
for prog in herdr claude codex gh git; do
  if command -v "$prog" >/dev/null 2>&1; then
    ok "$prog ($(command -v "$prog"))"
  else
    fout "$prog ontbreekt"
  fi
done

kop "2. Herdr-skill voor Claude Code"
if command -v herdr >/dev/null 2>&1; then
  mkdir -p .claude/skills/herdr
  if herdr --skill > .claude/skills/herdr/SKILL.md.tmp && [ -s .claude/skills/herdr/SKILL.md.tmp ]; then
    mv .claude/skills/herdr/SKILL.md.tmp .claude/skills/herdr/SKILL.md
    ok ".claude/skills/herdr/SKILL.md bijgewerkt"
  else
    rm -f .claude/skills/herdr/SKILL.md.tmp
    fout "'herdr --skill' gaf geen uitvoer; SKILL.md niet bijgewerkt"
  fi
else
  fout "overgeslagen: herdr ontbreekt"
fi

kop "3. Herdr-integraties"
if command -v herdr >/dev/null 2>&1; then
  for agent in claude codex; do
    if herdr integration install "$agent"; then
      ok "integratie $agent geïnstalleerd"
    else
      fout "integratie $agent mislukt"
    fi
  done
  echo
  herdr integration status || fout "'herdr integration status' mislukt"
else
  fout "overgeslagen: herdr ontbreekt"
fi

kop "4. GitHub CLI"
if command -v gh >/dev/null 2>&1; then
  if gh auth status; then
    ok "gh is ingelogd"
  else
    fout "gh is niet ingelogd: draai 'gh auth login'"
  fi
else
  fout "overgeslagen: gh ontbreekt"
fi

kop "5. Uitwisselmap voor agents"
mkdir -p .herdr-tmp/fanout
ok ".herdr-tmp/ staat klaar (staat in .gitignore)"

kop "Klaar"
if [ "$FOUTEN" -gt 0 ]; then
  printf '  %s punt(en) hierboven vragen aandacht.\n' "$FOUTEN"
else
  ok "alles in orde"
fi
echo
echo "Herhaal dit script na elke Herdr-upgrade."
