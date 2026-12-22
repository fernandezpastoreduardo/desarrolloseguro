#!/usr/bin/env bash
# Fusión segura de un PR: exige CI verde sobre el SHA actual del PR y sobre la base ACTUAL de main.
# Sustituye a la cola de fusión de GitHub (no disponible en repos de cuenta personal).
# Uso: scripts/ds-safe-merge.sh N
# Códigos: 0 fusionado, 2 base obsoleta (CI relanzada cerrando/reabriendo), 3 CI no verde o pendiente, 4 otro motivo.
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

gh pr merge "$N" --merge >/dev/null 2>&1
fin=$(gh pr view "$N" --json state -q .state 2>/dev/null | tail -1)
echo "PR $N: $fin"
[ "$fin" = "MERGED" ] || exit 4
bash "$script_dir/ds-sync-main.sh" 2>&1 | tail -1
