#!/usr/bin/env bash
# Fusión segura de un PR: exige CI verde sobre el SHA actual del PR y sobre la base ACTUAL de main.
# Sustituye a la cola de fusión de GitHub (no disponible en repos de cuenta personal).
# Uso: scripts/ds-safe-merge.sh N
# Códigos: 0 fusionado, 2 base obsoleta (CI relanzada cerrando/reabriendo), 3 CI no verde o pendiente, 4 otro motivo,
#          5 fusionado pero sobre una base distinta de la probada por CI (no se revierte: revisar main).
# Ventana residual: entre la última comprobación de main y la petición de fusión a GitHub, main todavía puede
# avanzar. `--match-head-commit` fija solo la cabeza de la PR, no la base. El código 5 detecta ese caso después
# de fusionar; evitarlo del todo exige la protección de rama «require branches to be up to date» (decisión del repo).
set -u
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
script_dir="$(cd "$(dirname "$0")" && pwd)"
N="${1:?uso: ds-safe-merge.sh N}"
root="$(git rev-parse --show-toplevel)" || exit 4
cd "$root" || exit 4
R="${DS_REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null)}"
[ -n "$R" ] || { echo "No se pudo determinar el repositorio (define DS_REPO)"; exit 4; }

state=$(gh pr view "$N" --json state,baseRefName,headRefOid,headRefName -q '[.state,.baseRefName,.headRefOid,.headRefName]|@tsv' 2>/dev/null | tail -1)
IFS=$'\t' read -r st base head branch <<<"$state"
[ "$st" = "OPEN" ] || { echo "PR $N no está OPEN ($st)"; exit 4; }
[ "$base" = "main" ] || { echo "PR $N tiene base $base, no main"; exit 4; }

main_sha=$(gh api "repos/$R/branches/main" -q .commit.sha)
run=$(gh api "repos/$R/actions/runs?head_sha=$head&event=pull_request&per_page=5" \
  -q '.workflow_runs|map(select(.name=="CI/CD Desarrollo Seguro"))|sort_by(.created_at)|last|[.id,.status,.conclusion,(.pull_requests[0].base.sha // "")]|@tsv')
IFS=$'\t' read -r rid rstatus rconc rbase <<<"$run"
[ -n "${rid:-}" ] || { echo "Sin ejecución de CI para ${head:0:8}"; exit 3; }
[ "$rstatus" = "completed" ] || { echo "CI en curso (run $rid)"; exit 3; }
[ "$rconc" = "success" ] || { echo "CI no verde: $rconc (run $rid)"; exit 3; }

if [ -n "$rbase" ] && [ "$rbase" != "$main_sha" ]; then
  echo "Base obsoleta: la CI probó contra ${rbase:0:8} y main es ${main_sha:0:8}. Relanzo CI (cerrar/reabrir)."
  gh pr close "$N" >/dev/null 2>&1 && gh pr reopen "$N" >/dev/null 2>&1
  exit 2
fi

# Re-verificación de la base justo antes de fusionar: si main avanzó desde la comprobación anterior,
# la CI no probó la base que se va a fusionar.
main_now=$(gh api "repos/$R/branches/main" -q .commit.sha 2>/dev/null | tail -1)
if [ "$main_now" != "$main_sha" ]; then
  echo "Base obsoleta: main avanzó durante la comprobación (${main_sha:0:8} -> ${main_now:0:8}). Relanzo CI (cerrar/reabrir)."
  gh pr close "$N" >/dev/null 2>&1 && gh pr reopen "$N" >/dev/null 2>&1
  exit 2
fi

# --match-head-commit impide fusionar una cabeza de PR distinta de la probada por CI.
gh pr merge "$N" --merge --match-head-commit "$head" >/dev/null 2>&1
fin=$(gh pr view "$N" --json state -q .state 2>/dev/null | tail -1)
echo "PR $N: $fin"
[ "$fin" = "MERGED" ] || exit 4

# Comprobación posterior: el primer padre de la fusión debe ser la base que probó la CI.
merge_oid=$(gh pr view "$N" --json mergeCommit -q .mergeCommit.oid 2>/dev/null | tail -1)
merge_parent=$(gh api "repos/$R/commits/$merge_oid" -q '.parents[0].sha' 2>/dev/null | tail -1)
if [ "$merge_parent" != "$main_sha" ]; then
  echo "PR $N: FUSIÓN SOBRE BASE NO PROBADA: primer padre ${merge_parent:0:8}, CI probó ${main_sha:0:8}. No se revierte automáticamente; revisar main."
  exit 5
fi
bash "$script_dir/ds-sync-main.sh" 2>&1 | tail -1
