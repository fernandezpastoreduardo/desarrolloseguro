# Registro de accesos del Caddy del VPS

## Estado y alcance

Caddy no está en este repositorio. Es el proxy público del VPS (contenedor `grumphya-proxy-1`, según
`agentic-guidelines/desarrollo-seguro/api-trusted-proxy-ingress.md`) y lo gestiona el desarrollador fuera del repo.
El repositorio solo aporta el fragmento `docker/Caddyfile.development-security`, que no contiene ninguna directiva `log`.

**No conocemos la configuración real del Caddyfile en producción.** Por eso la primera acción es la comprobación
previa de solo lectura (paso 1). Este procedimiento no se ha ejecutado en ningún host.

## Decisión recomendada: apagar el registro de accesos

Caddy no escribe registro de accesos salvo que un sitio tenga una directiva `log`. Apagarlo es lo que coincide con
`access_log off` de nginx y con la política publicada.

Alternativa, **no recomendada**: registro en fichero con `roll_keep_for 720h` y enmascarado de IP con el filtro
`ip_mask`. Añade datos en disco sin necesidad y exige volumen, rotación y verificación del enmascarado.

## Residual que queda fuera de este procedimiento

- Los errores de runtime de Caddy van a stderr y, por tanto, al json-file del contenedor. Algunos errores (p. ej. de TLS)
  pueden incluir la IP del cliente. La comprobación la cuenta (`ip_in_logs`) pero no la elimina.
- El json-file de Docker no tiene límite de edad. Este procedimiento fija la rotación por tamaño, pero el plazo de
  30 días solo se cumple si el contenedor de Caddy se recrea periódicamente (fuera de este repositorio).

## Comprobación previa (solo lectura)

```
DS_CADDY_CONTAINER=<nombre del contenedor> \
DS_CADDYFILE_PATH=<ruta del Caddyfile en el host> \
DS_CADDY_LOG_SINCE=24h \
bash scripts/log-dump/check-caddy-logs.sh
```

Salida: `caddy_logs=ok` (rc 0) o `caddy_logs=findings n=N` con líneas `finding item=... count=N` (rc 1). Hallazgos:
`log_output_file` (escribe fichero de accesos), `log_directive` (directiva `log` por sitio), `json_no_rotation`
(sin max-size/max-file) e `ip_in_logs` (cuenta líneas con una IPv4, nunca las imprime). rc 2 = configuración ausente.

## Pasos

1. Ejecutar la comprobación previa y anotar los hallazgos.
2. Copia de seguridad del Caddyfile (en el mismo host, permisos restringidos).
3. Añadir `docker/caddy/development-security-caddy-logging.caddy` al bloque global del Caddyfile. Quitar cualquier
   directiva `log` por sitio y cualquier `output file`. No tocar los bloques de otros dominios más allá de esas directivas.
4. Validar antes de recargar: `docker exec <contenedor> caddy validate --config <ruta dentro del contenedor>`.
   Si falla, no recargar.
5. Recargar: `docker exec <contenedor> caddy reload --config <ruta dentro del contenedor>`.
6. Verificación posterior: repetir la comprobación del paso 1 tras 24 h de tráfico real. Se espera `caddy_logs=ok`.
   Si aparece `ip_in_logs`, revisar qué error la produce antes de darlo por cerrado: es el residual documentado.

## Rollback

- Restaurar la copia del paso 2, validar con `caddy validate` y recargar con `caddy reload`. Esto devuelve la
  configuración anterior. Los accesos no registrados no se recuperan, porque nunca se generaron.
- Si la recarga falla, Caddy sigue sirviendo la configuración anterior. No reiniciar el contenedor como primer recurso:
  corta el proxy público.

## Orden de publicación: host primero (dictamen 35, punto 5)

El texto de la política con «30 días» **no se publica** mientras el host no esté corregido. Orden obligatorio:

1. Aplicar en el host: el Caddyfile de los pasos 2–5, la plantilla de journald (`deploy/journald`) y la comprobación
   de retención del host.
2. Ejecutar la puerta, solo lectura, sobre la política que se va a publicar:

   ```
   DS_CADDY_CONTAINER=<contenedor> DS_CADDYFILE_PATH=<Caddyfile> DS_CADDY_LOG_SINCE=24h \
   DS_JOURNALD_HOST_CONF=<fichero de journald del host> DS_LOG_DUMP_DOCKER_LOG_DIR=<carpeta json-file> \
   DS_LOG_NGINX_ERROR_DIR=<carpeta error_log> DS_LOG_JSON_FAIL_BYTES=<bytes> DS_LOG_DUMP_PROJECT=<proyecto> \
   bash scripts/log-dump/policy-host-gate.sh desarrollo-seguro/politica-de-privacidad.html
   ```

3. Solo publicar el texto con «30 días» si la salida es `policy_host_gate=ok` (rc 0). Con `blocked item=...` (rc 4)
   no se publica; con `not_applicable` no hace falta, pero la política ya no afirma ese plazo.

La puerta no despliega nada ni modifica el host. Es un paso manual: el despliegue no la invoca. Si se quiere bloquear
automáticamente, hay que añadirla al despliegue, y esa decisión queda abierta.

Lo que la puerta no comprueba: que el plazo de 30 días se cumpla en el tiempo. El json-file de Caddy no tiene límite de
edad; eso depende de la recreación periódica del contenedor, que está fuera del repositorio.

## Verificación sin exponer datos

- El script solo imprime nombres de hallazgo y recuentos: no imprime IP, rutas, nombres de fichero ni contenido de logs.
- No pegar la salida de `docker logs` ni el contenido del Caddyfile en tickets o chats.
- La comprobación no escribe, no recarga y no reinicia nada: solo ejecuta `docker inspect`, `docker logs` y lectura del fichero.

## Validación de la plantilla

La plantilla no se ha validado con el binario de Caddy: no hay imagen de Caddy en local y el repositorio no declara
ninguna. La validación estructural está en `scripts/caddy-access-log.spec.mjs`. El paso 4 la valida en el propio host
antes de recargar.
