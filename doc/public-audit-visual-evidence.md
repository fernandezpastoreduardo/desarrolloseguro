# Evidencia visual de la ausencia de aviso

Cuando un análisis no ve aviso de consentimiento y hay cookies no exentas, el worker guarda cifrados dos recortes de la primera vista de cada carga. Solo con esas imágenes se aplica el tope de 39. Regla y detalle técnico: `agentic-guidelines/desarrollo-seguro/public-audit-v2-visual-evidence.md`.

## El secreto

Fichero `/opt/desarrollo-seguro/secrets/development_security_evidence_capture_key`, de root, 0600 o 0400, con 32 bytes en base64 en una línea:

```sh
umask 077; openssl rand -base64 32 > /opt/desarrollo-seguro/secrets/development_security_evidence_capture_key
```

- El despliegue se detiene al principio si el fichero falta o tiene otro propietario o permisos.
- Vacío: no se guarda ninguna imagen ni se aplica el tope; el análisis sigue igual.
- No hay rotación. **No lo cambies**: las imágenes ya guardadas dejarían de poder abrirse.
- La clave no está en la base de datos. Las copias de seguridad no llevan las imágenes (`pg_dump --exclude-table-data=public.ds_public_audit_visual_evidence`): tras restaurar, los informes se abren con su hash y `read` responde `public_audit_visual_evidence_not_found`. El registro de accesos sí se copia.

## Consultar una imagen

Desde el servidor, en el proyecto de Compose. `-T` evita el terminal y la imagen se redirige a un fichero que hay que borrar al terminar:

```sh
docker compose -f compose.production.yaml exec -T -u node \
  -e DS_WORKER_DATABASE_URL_FILE=/run/development-security-secrets/worker-database-url \
  -e DS_WORKER_DATABASE_TLS_CA_FILE=/run/development-security-secrets/database-ca.crt \
  -e DS_WORKER_DATABASE_TLS_REQUIRED=true \
  -e DS_EVIDENCE_CAPTURE_KEY_FILE=/run/development-security-secrets/evidence-capture-key \
  development-security-worker \
  node apps/desarrollo-seguro/worker/dist/public-audit-visual-evidence-access.js \
  list --report <id del informe> --actor <quién> --reason <por qué>
```

`read --ref <uuid>` entrega el JPEG; `delete --ref <uuid>` lo borra (oposición). Todo acceso queda registrado. Las imágenes se borran solas a los 90 días, salvo conservación activa.

## Evidencia de los intentos de envío a Microsoft Clarity (migración 111)

Spec: `agentic-guidelines/desarrollo-seguro/public-audit-v2-session-replay-request-evidence.md`, tramo 4. Usa la misma
clave (con una subclave HKDF propia): sin clave no se registra nada. Detalle cifrado 90 días; referencia, fecha, hash y
resultado, el plazo del informe. Los datos de la tabla de detalle no entran en las copias.

Acceso, en el contenedor del worker (cada uso queda registrado):

```sh
node dist/public-audit-clarity-evidence-access.js list --report <id> --actor <quién> --reason <motivo>
node dist/public-audit-clarity-evidence-access.js read --ref <uuid> --actor <quién> --reason <motivo> > registro.json
node dist/public-audit-clarity-evidence-access.js delete --ref <uuid> --actor <quién> --reason <motivo>
```
