# Captura pública en el laboratorio Docker LAB-04

LAB-04 incorpora una comprobación aislada del opener de sesiones Docker de la captura pública. Se ejecuta desde el runtime coordinator de prueba con las imágenes temporales construidas para esa ejecución. No requiere dispatch del Worker, acceso a Luna, guardar un informe ni publicar cambios.

El laboratorio hace dos sesiones Chromium nuevas contra `scan-${RUN_ID}.example.net/capture`. La URL canónica completa llega en el mensaje de inicio y se mantiene igual en las ramas de rechazo y aceptación/retirada; la navegación no se reconstruye desde el hostname. `/capture` muestra los mismos estados deterministas que `/` y deja intacta la ruta histórica `/consent` usada por la UI previa. La primera sesión rechaza el consentimiento. La segunda acepta, recarga, retira y vuelve a recargar. Comparten el presupuesto de 16 MiB de una auditoría. El runner comprueba las capturas completas de cada etapa, el estado de la cookie sintética `_ga`, el límite pasado al proxy y sus estadísticas de bytes.

El proxy de laboratorio permite únicamente el hostname sintético exacto, y su adaptador lo conecta al fixture privado de esa ejecución en puertos HTTP/HTTPS. Comprueba que otros hosts, loopback, IP privadas no fixture y conexiones directas desde la red de captura quedan bloqueados. Esa excepción solo existe dentro de los recursos LAB; las reglas de producción no cambian.

Para sesiones del opener que activan `DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED=1`, el entrypoint fixture del proxy inicia además el collector DNS y el servidor de control compilados del worker. El coordinador actualiza la fase antes de cada checkpoint y extrae facts mediante `docker exec` acotado y verificado por ID y etiquetas. El control escucha en loopback dentro del proxy y no se inicia en el modo del fixture sin opt-in.

El fixture sirve en `/` una pantalla accesible sin cookies de tracking en el estado inicial. La aceptación crea una cookie sintética; la retirada la elimina y persiste tras reload. La ruta histórica `/consent` continúa disponible para el recorrido UI preexistente.

Chromium en Linux usa una base NSS propia. La imagen efímera LAB instala `libnss3-tools`; al iniciar el contenedor de captura, un shim limitado al ID de imagen de esa ejecución y al entrypoint de sesión importa la CA sintética en `$HOME/.local/share/pki/nssdb`. El wrapper NSS se invoca desde `/workspace/apps/desarrollo-seguro/worker/scripts/public-audit-lab/lab-capture-nss-entrypoint.mjs`, que es el destino de copia en la imagen. El opener fija `HOME=/tmp` y `/tmp` es tmpfs, así que la confianza solo existe durante la captura. El shim comprueba UID 1001, el host y la CA. Cada sesión genera su propio UUID; el shim enlaza ese ID con el nombre de contenedor y red, e inspecciona el daemon Docker seleccionado para confirmar que la red existe, es interna y tiene las etiquetas `runId` y `public-audit-capture-network`. Rechaza redes distintas, especiales o duplicadas antes de ejecutar el entrypoint original. Chromium navega con la verificación TLS normal, sin ignorar errores de certificado. El smoke de construcción valida la base NSS; el recorrido de dos sesiones valida la navegación TLS real al fixture.

El image builder compila el paquete worker desde el checkout actual con las dependencias ya presentes y empaqueta en la imagen del navegador solo los `.js` de runtime de `worker/dist`. No copia pruebas, archivos de configuración secretos ni `node_modules`, y no instala paquetes. La imagen recibe esos artefactos mediante `COPY`; no usa bind mounts al ejecutar la sesión. El smoke compara el SHA-256 del lector incluido con el generado por esa compilación y comprueba su límite de seis mensajes antes de iniciar la navegación.

El shim acepta para Chromium una única lista exacta de opciones de sandbox generadas por el opener: red de sesión interna verificada, UID 1001, capabilities eliminadas, `no-new-privileges`, límites de recursos, filesystem de solo lectura y `/tmp` temporal. Rechaza opciones adicionales que habiliten dispositivos, capabilities, namespaces del host o perfiles de seguridad relajados.

El cleanup tiene dos fases: antes de `compose down` elimina solo contenedores efímeros etiquetados de esta ejecución; después de Compose limpia redes, volúmenes, imágenes y contenedores residuales. Así, Compose puede desconectar sus servicios antes de retirar redes compartidas como `edge`. Los fallos de enumeración, inspección o eliminación hacen fallar el runner. Tras Compose y la retirada explícita de la red centinela, vuelve a comprobar que no quedan recursos del proyecto. No usa `docker network prune` ni limpieza global.

El bridge entrega el agregado al callback de coordinación antes de confirmar por
el socket el terminal de cuota o de finalizar la conexión. Si falla esa entrega,
registra solo `result_persistence` / `capture_result_persistence_failed`, omite
el terminal y cierra el socket; el mensaje de excepción no se registra.

Si el comando Docker de captura termina antes de entregar evidencia, el LAB conserva temporalmente solo etapa, códigos, señal, contadores de bytes y etiquetas de listas fijas: componente (`nss`, `capture_runtime`, `playwright`, `node_runtime`, `docker_daemon` o `unknown`), tipo de error, clase de fallo y dependencia ausente (`core_package`, `persistence_package`, `parse5`, `playwright`, `playwright_core`, `capture_session_entrypoint`, `other`, `none` o `unknown`). Las clases y dependencias se determinan en memoria comparando solo las primeras ocho líneas con reglas allowlisted; no se guardan nombres arbitrarios, rutas, líneas ni texto. Una salida desconocida con código distinto de cero se registra como `docker_capture_child_exit`. No se guarda ni muestra stderr bruto.

Los errores internos del shim Docker se limitan a un conjunto cerrado de códigos documentado en `agentic-guidelines/desarrollo-seguro/lab04-docker-capture-session-opener.md`. Cualquier mensaje desconocido se reduce a `lab_docker_command_failed` para evitar que texto arbitrario entre en los diagnósticos.

Para ejecutarlo, define `IMAGE_REVISION` con el tag local de las imágenes y pásalas en el orden usado por CI:

```bash
bash scripts/run-development-security-public-audit-lab-04.sh \
  "desarrolloseguro-api:${IMAGE_REVISION}" \
  "desarrolloseguro-web:${IMAGE_REVISION}" \
  "desarrolloseguro-worker:${IMAGE_REVISION}" \
  "desarrolloseguro-runtime:${IMAGE_REVISION}" \
  "desarrolloseguro-executor:${IMAGE_REVISION}" \
  desarrolloseguro-postgres:pg19-candidate \
  "desarrolloseguro-egress-broker:${IMAGE_REVISION}" \
  "desarrolloseguro-privacy-egress:${IMAGE_REVISION}" \
  "desarrolloseguro-privacy-browser:${IMAGE_REVISION}"
```

Un resultado correcto incluye `LAB-04_STAGE stage=docker_session_opener phase=passed` y luego el resultado del recorrido UI/informe que ya cubría LAB-04. En la sesión del opener se verifican dos ramas, los checkpoints DNS y de consentimiento, los límites del proxy y el cleanup; el recorrido UI registra después `state=fresh` en polling y renderiza el informe persistido. Si el daemon Docker no está disponible o no permite construir y ejecutar estos contenedores, la prueba de integración no se considera realizada.

