#!/usr/bin/env bash
# Instalación idempotente de la copia diaria cifrada de la BD. Cada paso comprueba el estado y solo cambia lo que falta.
# Por defecto no cambia nada: --check cuenta qué haría; --apply lo hace.
#
# Uso: install-backup.sh (--check | --apply) [--project NOMBRE] [--image IMAGEN] [--enable-timer]
#                         [--prefix RAIZ] [--no-systemd]
#   --project/--image   proyecto Compose e imagen de la BD. Si se omiten y no hay un env ya escrito, se leen del
#                       contenedor de la BD en marcha (una sola coincidencia) o se rechaza.
#   --enable-timer      además activa y arranca ds-backup.timer (si no, solo se instala)
#   --prefix RAIZ       instala bajo RAIZ en lugar de / (ensayos); implica no tocar systemd
#   --no-systemd        no ejecuta systemctl (hosts de prueba sin systemd)
# La clave de cifrado se crea una sola vez (modo 0400) y NUNCA se imprime. Tras crearla hay que copiarla fuera del servidor.
# Salida: líneas «paso=… estado=ok|falta|hecho» y un resumen. Códigos: 0 correcto (en --check: sin cambios pendientes) ·
#   1 --check con cambios pendientes · 2 uso o configuración · 3 fallo al aplicar
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
SRC_OPS=$HERE
MODE=""; PROJECT=""; IMAGE=""; ENABLE=0; PREFIX=""; SYSTEMD=1
while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE=check ;; --apply) MODE=apply ;; --enable-timer) ENABLE=1 ;; --no-systemd) SYSTEMD=0 ;;
    --project) PROJECT=${2:-}; shift ;; --image) IMAGE=${2:-}; shift ;; --prefix) PREFIX=${2:-}; SYSTEMD=0; shift ;;
    *) echo "install_backup=refused reason=argument_unknown arg=$1" >&2; exit 2 ;;
  esac
  shift
done
[ -n "$MODE" ] || { echo "uso: install-backup.sh (--check | --apply) [--project N] [--image I] [--enable-timer] [--prefix R] [--no-systemd]" >&2; exit 2; }
if [ "$MODE" = apply ] && [ -z "$PREFIX" ] && [ "$(id -u)" -ne 0 ]; then echo "install_backup=refused reason=needs_root" >&2; exit 2; fi

P=$PREFIX
CONF=$P/etc/ds-backup; BKDIR=$P/var/backups/ds-db; OPSROOT=$P/opt/desarrollo-seguro/ops; UNITS=$P/etc/systemd/system
KEY=$CONF/backup.key; ENVF=$CONF/ds-backup.env
pending=0; failed=0
state() { echo "paso=$1 estado=$2${3:+ $3}"; }
need() { pending=$((pending + 1)); }   # falta algo: en --check se cuenta; en --apply se hace después

# Valores de proyecto e imagen: argumento > env ya instalado > contenedor en marcha.
envval() { sed -n "s/^$1=//p" "$ENVF" 2>/dev/null | head -n 1; }
if [ -z "$PROJECT" ]; then PROJECT=$(envval DS_OPS_COMPOSE_PROJECT); fi
if [ -z "$IMAGE" ]; then IMAGE=$(envval DS_OPS_DB_IMAGE); fi
case "$PROJECT$IMAGE" in *CAMBIAR*) PROJECT=""; IMAGE="" ;; esac
if { [ -z "$PROJECT" ] || [ -z "$IMAGE" ]; } && command -v docker >/dev/null 2>&1; then
  rows=$(docker ps --filter label=com.docker.compose.service=development-security-database \
    --format '{{.Label "com.docker.compose.project"}} {{.Image}}' 2>/dev/null)
  if [ "$(printf '%s\n' "$rows" | grep -c .)" -eq 1 ]; then
    : "${PROJECT:=${rows%% *}}"; : "${IMAGE:=${rows#* }}"
    state detectar ok "project=$PROJECT image=$IMAGE (del contenedor de la BD en marcha)"
  fi
fi
if [ -z "$PROJECT" ] || [ -z "$IMAGE" ]; then
  echo "install_backup=refused reason=project_or_image_unknown (usa --project y --image)" >&2; exit 2
fi
[[ "$PROJECT" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || { echo "install_backup=refused reason=project_invalid" >&2; exit 2; }
[[ "$IMAGE" =~ ^[A-Za-z0-9._/:@-]+$ ]] || { echo "install_backup=refused reason=image_invalid" >&2; exit 2; }

doit() { [ "$MODE" = apply ] || return 0; "$@" || { failed=$((failed + 1)); echo "paso_fallido=$*" >&2; return 1; }; }

# 1. Directorios (solo root).
for d in "$CONF" "$BKDIR"; do
  if [ -d "$d" ] && [ "$(stat -c %a "$d")" = 700 ]; then state "dir:${d#"$P"}" ok
  else need; state "dir:${d#"$P"}" falta; doit install -d -m 700 "$d" && [ "$MODE" = apply ] && state "dir:${d#"$P"}" hecho; fi
done

# 2. Clave: se crea una vez; nunca se imprime ni se sobrescribe.
if [ -e "$KEY" ]; then
  mode=$(stat -c %a "$KEY")
  if [ "$mode" = 400 ] && [ -s "$KEY" ]; then state clave ok "(modo 0400, no se muestra)"
  else state clave error "modo=$mode o vacía: corrígela a mano (chmod 0400); no se toca"; failed=$((failed + 1)); fi
else
  need; state clave falta "(se generará con 48 bytes aleatorios, modo 0400)"
  if [ "$MODE" = apply ]; then
    ( umask 077; head -c 48 /dev/urandom | base64 -w0 > "$KEY.tmp" ) && chmod 0400 "$KEY.tmp" && mv "$KEY.tmp" "$KEY" \
      && { state clave hecho; echo "AVISO: clave nueva en ${KEY#"$P"}. Cópiala FUERA del servidor ahora (scp; no la imprimas). Sin ella no hay recuperación." >&2; } \
      || { failed=$((failed + 1)); echo "paso_fallido=clave" >&2; }
  fi
fi

# 3. Variables.
render_env() {
  sed -e "s#^DS_OPS_COMPOSE_PROJECT=.*#DS_OPS_COMPOSE_PROJECT=$PROJECT#" -e "s#^DS_OPS_DB_IMAGE=.*#DS_OPS_DB_IMAGE=$IMAGE#" \
    -e "s#^DS_OPS_BACKUP_DIR=.*#DS_OPS_BACKUP_DIR=${BKDIR#"$P"}#" -e "s#^DS_OPS_BACKUP_KEY_FILE=.*#DS_OPS_BACKUP_KEY_FILE=${KEY#"$P"}#" \
    "$SRC_OPS/ds-backup.env.example"
  # Registro de revocaciones de sellos (fuera de la base y de las copias; ver suppression-registry.sh).
  echo "DS_OPS_SUPPRESSION_REGISTRY=${CONF#"$P"}/suppressions.tsv"
}
if [ -f "$ENVF" ]; then
  if [ "$(stat -c %a "$ENVF")" != 600 ]; then need; state env falta "(modo distinto de 0600)"; doit chmod 600 "$ENVF" && [ "$MODE" = apply ] && state env hecho; else state env ok "(existente; no se reescribe)"; fi
  for v in DS_OPS_COMPOSE_PROJECT DS_OPS_DB_NAME DS_OPS_DB_USER DS_OPS_DB_OWNER DS_OPS_DB_IMAGE DS_OPS_BACKUP_DIR DS_OPS_BACKUP_KEY_FILE DS_OPS_SUPPRESSION_REGISTRY DS_OPS_RESTORE_TIMEOUT_S; do
    [ -n "$(envval $v)" ] || { state env error "falta $v en ${ENVF#"$P"}"; failed=$((failed + 1)); }
  done
else
  need; state env falta "(se escribirá con project=$PROJECT image=$IMAGE)"
  if [ "$MODE" = apply ]; then
    ( umask 077; render_env > "$ENVF.tmp" ) && chmod 600 "$ENVF.tmp" && mv "$ENVF.tmp" "$ENVF" && state env hecho || { failed=$((failed + 1)); echo "paso_fallido=env" >&2; }
  fi
fi

# 3b. Registro de revocaciones de sellos (vacío al crearlo; nunca se reescribe). Sin él, la restauración se rechaza.
REG=$CONF/suppressions.tsv
if [ -f "$REG" ]; then
  if [ "$(stat -c %a "$REG")" = 600 ] || [ "$(stat -c %a "$REG")" = 400 ]; then state registro-supresiones ok; else state registro-supresiones error "(modo inseguro; no se corrige solo)"; failed=$((failed + 1)); fi
else
  need; state registro-supresiones falta "(se creará vacío, modo 0600)"
  if [ "$MODE" = apply ]; then
    ( umask 077; : > "$REG" ) && state registro-supresiones hecho || { failed=$((failed + 1)); echo "paso_fallido=registro-supresiones" >&2; }
  fi
fi

# 4. Scripts en una ruta estable (la release cambia en cada despliegue).
DST_OPS=$OPSROOT/scripts/ops
if [ -d "$DST_OPS" ] && diff -rq "$SRC_OPS" "$DST_OPS" >/dev/null 2>&1; then state scripts ok
else
  need; state scripts falta "(copiar a ${DST_OPS#"$P"})"
  if [ "$MODE" = apply ]; then
    ( mkdir -p "$OPSROOT/scripts" && rm -rf "$DST_OPS" && cp -a "$SRC_OPS" "$DST_OPS" && chmod -R go-w "$DST_OPS" ) && state scripts hecho || { failed=$((failed + 1)); echo "paso_fallido=scripts" >&2; }
  fi
fi

# 5. Unidades de systemd (con @DS_REPO@ sustituido).
changed_units=0
for u in ds-backup.service ds-backup-alert.service ds-backup.timer; do
  want=$(sed "s#@DS_REPO@#${OPSROOT#"$P"}#g" "$SRC_OPS/$u")
  if [ -f "$UNITS/$u" ] && [ "$(cat "$UNITS/$u")" = "$want" ]; then state "unidad:$u" ok
  else
    need; changed_units=1; state "unidad:$u" falta
    if [ "$MODE" = apply ]; then
      { mkdir -p "$UNITS" && printf '%s\n' "$want" > "$UNITS/$u.tmp" && chmod 644 "$UNITS/$u.tmp" && mv "$UNITS/$u.tmp" "$UNITS/$u"; } && state "unidad:$u" hecho || { failed=$((failed + 1)); echo "paso_fallido=unidad:$u" >&2; }
    fi
  fi
done
if [ "$SYSTEMD" -eq 1 ] && command -v systemctl >/dev/null 2>&1; then
  if [ "$MODE" = apply ] && [ "$changed_units" -eq 1 ]; then systemctl daemon-reload && state systemd-recargar hecho || failed=$((failed + 1)); fi
  if [ "$ENABLE" -eq 1 ]; then
    if systemctl is-enabled --quiet ds-backup.timer 2>/dev/null && systemctl is-active --quiet ds-backup.timer 2>/dev/null; then state timer ok
    else need; state timer falta "(activar ds-backup.timer)"; [ "$MODE" = apply ] && { systemctl enable --now ds-backup.timer && state timer hecho || failed=$((failed + 1)); }; fi
  else
    state timer omitido "(sin --enable-timer: haz antes una copia a mano con «systemctl start ds-backup.service»)"
  fi
else
  state systemd omitido "(sin systemctl o con --prefix/--no-systemd)"
fi

if [ "$failed" -gt 0 ]; then echo "install_backup=failed errores=$failed"; exit 3; fi
if [ "$MODE" = check ]; then
  if [ "$pending" -gt 0 ]; then echo "install_backup=check cambios_pendientes=$pending"; exit 1; fi
  echo "install_backup=check nada_que_hacer"; exit 0
fi
if [ "$pending" -gt 0 ]; then echo "install_backup=applied cambios=$pending"; else echo "install_backup=applied nada_que_hacer"; fi
exit 0
