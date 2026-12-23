#!/bin/bash
# Crea o relinka un worktree de agente de DesarrolloSeguro sin pnpm install (git-hooks.md, P7-P10).
# Uso: ds-prep-worktree.sh <nombre-worktree> <rama> <base>
#   <nombre-worktree>  carpeta bajo .../Proyectos/desarrolloseguro.worktrees/
#   <rama>             rama de entrega (se crea si el worktree no existe)
#   <base>             punto de partida, p. ej. origin/main (solo si el worktree no existe)
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "Uso: $0 <nombre-worktree> <rama> <base>" >&2
  exit 2
fi
NAME="$1"; BRANCH="$2"; BASE="$3"
case "$NAME" in ""|*/*|.|..) echo "nombre-worktree no válido: $NAME" >&2; exit 2 ;; esac

ROOT="${DS_WORKTREES_ROOT:?define DS_WORKTREES_ROOT con la carpeta que contiene los worktrees}"
# DS_MAIN_CHECKOUT (opcional) indica el checkout principal si no está en $ROOT/main (p. ej. WSL, con
# el install en /srv/ds y los worktrees en /srv/ds-wt). Sin definir, el comportamiento no cambia.
MAIN="${DS_MAIN_CHECKOUT:-$ROOT/main}"
WT="$ROOT/$NAME"
# Reescritura de rutas absolutas del checkout principal ($MAIN) por el worktree ($WT) en el estado de pnpm.
# Delimitador de sed: un byte de control que no aparece en rutas; se escapan los metacaracteres BRE del
# patrón y los del reemplazo (\ y &), así la ruta sirve en cualquier máquina (Mac, Linux/WSL).
SED_DELIM=$'\001'
escape_bre() { printf '%s' "$1" | sed -e 's/[][\\.*^$]/\\&/g'; }
escape_repl() { printf '%s' "$1" | sed -e 's/[\\&]/\\&/g'; }
MAIN_SED_RE="$(escape_bre "$MAIN")"
WT_SED_RE="$(escape_repl "$WT")"
SKIP_RE='^(\.pnpm|\.bin|@desarrolloseguro|\.pnpm-task-run-state-v1|\.pnpm-workspace-state-v1\.json)$'
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/v26.13.1/bin"

if [ ! -d "$MAIN/node_modules" ]; then
  echo "Falta $MAIN/node_modules: el checkout principal debe tener las dependencias instaladas" >&2
  exit 1
fi

if [ -e "$WT" ]; then
  echo "Worktree existente, solo relinka: $WT"
else
  git -C "$MAIN" worktree add -b "$BRANCH" "$WT" "$BASE"
fi

# Enlaza cada entrada de src en dst (directorio real con un enlace por entrada). .pnpm, .bin y
# .pnpm-task-run-state-v1 son directorios reales con enlaces por entrada; el resto, enlaces de primer nivel.
mirror() {
  local src="$1" dst="$2" e n name
  mkdir -p "$dst"
  for name in .pnpm .bin .pnpm-task-run-state-v1; do
    if [ -d "$src/$name" ]; then
      mkdir -p "$dst/$name"
      for e in "$src/$name"/* "$src/$name"/.[!.]*; do
        [ -e "$e" ] || [ -L "$e" ] || continue
        ln -sfn "$e" "$dst/$name/$(basename "$e")"
      done
    fi
  done
  for e in "$src"/* "$src"/.[!.]*; do
    [ -e "$e" ] || [ -L "$e" ] || continue
    n=$(basename "$e")
    [[ "$n" =~ $SKIP_RE ]] && continue
    ln -sfn "$e" "$dst/$n"
  done
  if [ -f "$src/.pnpm-workspace-state-v1.json" ]; then
    sed "s${SED_DELIM}${MAIN_SED_RE}${SED_DELIM}${WT_SED_RE}${SED_DELIM}g" "$src/.pnpm-workspace-state-v1.json" > "$dst/.pnpm-workspace-state-v1.json"
    chmod 600 "$dst/.pnpm-workspace-state-v1.json"
  fi
}

mirror "$MAIN/node_modules" "$WT/node_modules"
while IFS= read -r nm; do
  mirror "$nm" "$WT/${nm#$MAIN/}"
done < <(find "$MAIN/apps" -maxdepth 4 -type d -name node_modules -not -path '*/node_modules/*')

# @desarrolloseguro es real y apunta a core/persistence de ESTE worktree.
for nm in "$WT/node_modules" $(find "$WT/apps" -maxdepth 4 -type d -name node_modules -not -path '*/node_modules/*'); do
  mkdir -p "$nm/@desarrolloseguro"
  for p in core persistence; do
    [ -d "$WT/apps/desarrollo-seguro/$p" ] && ln -sfn "$WT/apps/desarrollo-seguro/$p" "$nm/@desarrolloseguro/$p"
  done
done

# dist de core y persistence con los binarios locales (P9). Sin pnpm.
# core y persistence no tienen tsconfig.build.json: se compilan con su tsconfig.json (como su script build).
for p in core persistence; do
  pkg="$WT/apps/desarrollo-seguro/$p"
  (cd "$pkg" && ./node_modules/.bin/tsc -p tsconfig.json)
done
# worker: dist con tsconfig.build.json (P9).
(cd "$WT/apps/desarrollo-seguro/worker" && ./node_modules/.bin/tsc -p tsconfig.build.json)

echo "OK: $WT (rama $BRANCH)"
