# Runtime Chromium aislado para auditoría pública V2

## Alcance

Implementa el port concreto que satisface `open()` de
`createPublicAuditCaptureSessionV2`: dos contexts de rama secuenciales, browser
Chromium en red interna por análisis y proxy fijo como único egress. Devuelve
solo snapshots validados V2. No cambia, llama ni comparte protocolo/DTOs con
el opener, bridge, browser session o resultado V1. No modifica la auditoría
privada, entrypoints/queues, API, persistencia, scoring, scheduler o sello. El
runtime sigue sin wiring de producción hasta que su LAB Chromium V2 real pase.

Puede reutilizar primitivas neutrales de proceso Docker, validación de red,
labels/cleanup y arranque Playwright cuando sus contratos sean verificados;
no se permite reutilizar un resultado V1 como evidencia ni modificar sus
consumidores. La entrada de runtime contiene identidad, target URL validada,
hostname, rama, deadline, signal, presupuesto y configuración operativa
confiable; nunca acepta de petición/página flags, image, red, alias, socket,
ports, mounts, env o selector.

## Topología y permisos

- Crear red `internal` dedicada al análisis con UUID/role labels. Crear el
  proxy únicamente en la red egress operativa configurada y conectarlo también
  a esa red interna con alias fijo `public-capture-proxy` y puerto fijo 3128.
  El browser se conecta solo a la red interna. No publicar puertos en host,
  montar workspace, filesystem persistente o socket Docker, usar host/default
  network, ni conectar Chromium a egress directamente.
- Contenedores no root, filesystem read-only, tmpfs solo para estado efímero
  necesario, sin capabilities, `no-new-privileges`, límites cpu/mem/pids,
  imagen fijada por configuración, sin variables heredadas. No se pasan logs
  de navegación a stdout ni a Docker logs; diagnósticos son allowlisted.
- Usar el proxy egress existente con la política SSRF y resolver que fija IPv4.
  Redirects vuelven a autorizarse antes de conectar. Loopback, privado,
  link-local, reservado, IP literal, DNS mixto/rebind, esquema/puerto fuera de
  política y egress directo se bloquean. La captura no solicita body, postData,
  cookies/storage values, WebSocket frames, beacon payloads ni formularios.

## Sesión y checkpoints

`open()` crea los recursos de la rama y un contexto del navegador con el proxy
fijo. `captureCheckpoint(attribution)` acepta solo la siguiente atribución
canónica de esa rama:

- `reject`: `before_consent/initial`, `rejected/after_action`.
- `accept_withdraw`: `before_consent/initial`, `accepted/after_action`,
  `accepted/after_reload`, `after_withdrawal/after_action`,
  `after_withdrawal/after_reload`.

Cada checkpoint fija el contexto DNS antes de observar, establece observer
CDP V2 nuevo para una única navegación/ventana, navega o realiza solo la acción
de consentimiento ya contratada, toma una instantánea con un `observedAt` host
común, valida hechos de red/navegación/TLS/cabeceras y DNS disponible, reserva
el resultado allowlisted en el ledger global y destruye todos los mapas crudos
antes del siguiente checkpoint. No hace clic si el control no se identifica de
forma inequívoca. No envía solicitudes de escritura ni formularios reales. El
primer GET/HTTPS se mantiene bajo la URL válida entregada; el redirect sigue la
política por salto existente.

Cada rama se cierra totalmente antes de abrir la siguiente. `close()` confirma
detachment CDP, deshabilitación de Page/Network, cierre Playwright/context/
browser, cierre de duplex/control, término de browser/proxy containers y
borrado de red dedicada; un error o recurso superviviente impide devolver
éxito. Tras cancelación, lease perdido, timeout, error de cuota o fallo de
captura se ejecuta cleanup acotado y no se devuelve resultado de checkpoint
tardío. Recursos externos solo se eliminan por UUID y role labels de esta
ejecución; recursos ajenos se preservan.

El proxy DNS se fija por branch/phase/checkpoint antes del intento. La salida
DNS V2 es hostname scoped a la atribución, conserva su secuencia/estado/A/AAAA/
addressClass/authorization, no expone direcciones o CNAME, y no afirma unión a
un request CDP concreto. Si AAAA no se observa, host queda ambiguo, la
autorización de la familia egress no está probada o se exceden límites, la
fuente DNS queda incompleta. No se hace segunda resolución para construir
evidencia.

## Presupuesto

Compartir el único árbitro C3 de 16 MiB por análisis entre ambas ramas,
checkpoints, navegación, hechos deterministas, DNS, objetos retenidos y
serialización; no crear contadores locales. Reservar antes de copiar o retener
cualquier snapshot en chunks de máximo 512 KiB. Mantener el límite de filas
Core de 400 hechos por fuente y rama; al alcanzarse no aceptar otra fila y
marcar cobertura incompleta. No almacenar originales en disco. La excepción
aprobada de un WebSocket frame materializado transitoriamente por Chromium no
convierte el payload en evidencia permitida.

## LAB obligatorio antes de cualquier wiring

1. Nuevo LAB V2 separado de fixtures V1, con browser, proxy, servidor fixture
   HTTPS y red fixture etiquetados con run UUID; no abre puertos host ni monta
   Docker socket. Comprueba browser en una sola red interna y proxy único.
2. CA efímero y certificado hoja correcto importado en NSS del browser; TLS
   validado normalmente sin `--ignore-certificate-errors`. Cubrir respuesta
   `securityDetails`, certificado no confiable y SAN incorrecto, y confirmar
   que ningún caso negativo se proyecta como certificado válido.
3. Fixture acredita redirects permitidos, hostname final, 404/5xx, status,
   cabeceras, request/resourceTypes, consent/rechazo/aceptación/retirada,
   destinos privados/loopback rechazados, egress directo denegado, DNS A/AAAA
   por contexto, cancelación, cuota, cleanup terminal y preservación de sentinel
   externo. La salida carece de canaries URL/raw/IP/cookies/body.
4. Verificación completa con `pnpm --filter @desarrolloseguro/worker test`,
   suites de contrato/integración y LAB real local. Los 37 tests contractuales
   existentes son requisitos adicionales, pero no sustituyen Chromium V2 real.
   Sonar local y gates Lighthouse siguen `AGENTS.md`; no se instala software ni
   dependencia nueva. No push, job público ni deploy hasta que composition/API/
   informe y regresiones privadas estén completos.
