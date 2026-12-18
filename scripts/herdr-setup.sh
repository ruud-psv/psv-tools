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

heeft() { command -v "$1" >/dev/null 2>&1; }

# Schrijft de handleiding van een Herdr-programma naar .claude/skills/<naam>/SKILL.md.
skill() {
  local prog="$1" dir=".claude/skills/$1"
  mkdir -p "$dir"
  if "$prog" --skill < /dev/null > "$dir/SKILL.md.tmp" 2>/dev/null && [ -s "$dir/SKILL.md.tmp" ]; then
    mv "$dir/SKILL.md.tmp" "$dir/SKILL.md"
    ok "$dir/SKILL.md bijgewerkt"
  else
    rm -f "$dir/SKILL.md.tmp"
    fout "'$prog --skill' gaf geen uitvoer; $dir/SKILL.md niet bijgewerkt"
  fi
}

kop "1. Programma's op PATH"
for prog in claude codex gh git; do
  if heeft "$prog"; then
    ok "$prog ($(command -v "$prog"))"
  else
    fout "$prog ontbreekt"
  fi
done

DESKTOP=0; TERMINAL=0
if heeft hc && heeft herdr-app; then
  DESKTOP=1
  ok "Herdr-desktop-app: hc ($(command -v hc)) en herdr-app ($(command -v herdr-app))"
else
  printf '  - Herdr-desktop-app: hc en/of herdr-app niet gevonden\n'
fi
if heeft herdr; then
  TERMINAL=1
  ok "Herdr in de terminal: herdr ($(command -v herdr))"
else
  printf '  - Herdr in de terminal: herdr niet gevonden\n'
fi
if [ "$DESKTOP" = 0 ] && [ "$TERMINAL" = 0 ]; then
  fout "geen Herdr gevonden (desktop-app: hc + herdr-app; terminal: herdr)"
fi
if [ "$DESKTOP" = 0 ]; then
  echo "    Gebruik je de desktop-app? Draai dit script dan in een terminal-tab van de app;"
  echo "    daar staan hc en herdr-app waarschijnlijk wel op het PATH."
fi

kop "2. Herdr-handleidingen voor de agents"
[ "$DESKTOP" = 1 ] && { skill hc; skill herdr-app; }
[ "$TERMINAL" = 1 ] && skill herdr
[ "$DESKTOP" = 0 ] && [ "$TERMINAL" = 0 ] && fout "overgeslagen: geen Herdr gevonden"

kop "3. Integraties voor Herdr in de terminal"
if [ "$TERMINAL" = 1 ]; then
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
  echo "  - overgeslagen: herdr niet gevonden (alleen nodig voor Herdr in de terminal)"
fi

kop "4. GitHub CLI"
if heeft gh; then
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
