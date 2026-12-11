# Runtime Chromium aislado para auditoría pública V2

## Alcance

Implementa el port concreto que satisface `open()` de
`createPublicAuditCaptureSessionV2`: dos contexts de rama secuenciales, browser
Chromium en red interna por análisis y proxy fijo como único egress. Devuelve
solo snapshots validados por contratos V2 versionados. El contrato metadata V2
actual continúa describiendo los hechos de red, DNS, TLS, cabeceras y
navegación ya implementados. Para cuerpos/payloads, cookies/storage, frames,
beacon, subframes, scripts diferidos y visión se aplica la ampliación aprobada
en [`public-audit-observation-expansion-v2.md`](public-audit-observation-expansion-v2.md)
y el canal de interacción definido en
[`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md);
esas fuentes usan contratos nuevos separados, no campos añadidos a los parsers
metadata actuales. No cambia, llama ni comparte protocolo/DTOs con
el opener, bridge, browser session o resultado V1. No modifica la auditoría
privada, entrypoints/queues, API, persistencia, scoring, scheduler o sello. El
runtime sigue sin wiring de producción hasta que sus gates Chromium V2 reales,
incluida la cobertura adicional de la expansión, pasen.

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
  política y egress directo se bloquean. La decisión posterior que excluía
  cuerpos, postData, valores de cookies/storage, frames WebSocket, beacon,
  subframes y scripts diferidos queda supersedida por la expansión aprobada.
  Su observación solo se permite mediante lectores V2 acotados, allowlisted y
  efímeros según esa especificación; no relaja el proxy único, la autorización
  de destinos, la prohibición de persistir brutos ni la restricción de no enviar
  formularios de sitios auditados o solicitudes de escritura. Si un lector no
  existe, no puede acotar la fuente o no pasa su LAB, esa fuente se informa
  incompleta; no se presenta la ausencia de eventos como resultado negativo.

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
común, valida cada fuente disponible con su contrato versionado, reserva el
resultado allowlisted en el ledger global y destruye los mapas crudos antes del
siguiente checkpoint. La captura de frames, cuerpos, cookies/storage y otros
payloads sigue las cotas y proyecciones de la expansión; su consumo no crea
presupuesto adicional. No hace clic si el control no se identifica de forma
inequívoca. No envía solicitudes de escritura ni formularios de sitios
auditados; datos sintéticos solo se ejercitan en fixtures locales del LAB. El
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
Core de 400 hechos por fuente y rama; además, máximo 400 eventos NavigationFacts
por análisis y 400 filas por `(branch, phase, source)` a través de checkpoints,
conforme al protocolo executor. Los parsers/agregador FactsV2 actuales también
rechazan más de 400 filas por fuente y rama al combinar fases; mientras ese
contrato siga vigente, el límite agregado más estricto de 400 por fuente y rama
prevalece y evita producir un bundle inválido. El presupuesto de filas es
compartido por los observers del análisis: actualizaciones de una fila existente
no incrementan el contador, aunque su representación actualizada consume bytes
del ledger. La expansión añade límites por fuente: postData solicitado a
Chromium ≤512 KiB; body de respuesta ≤1 MiB por recurso en chunks ≤512 KiB;
valores raw de cookie/storage ≤16 KiB, con hasta 400 filas por origen y
checkpoint, nombre/clave ≤256 caracteres y facts saneados ≤16 KiB; el resto de
la cuota puede usarse para frames WebSocket bajo chunks ≤512 KiB. Se aplican
también los límites de frames, reservas y control headers definidos en
[`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md),
que es su única fuente de verdad. Estas cotas no autorizan lecturas sin alcance acotado: si la API
materializa un lote sin un límite previo viable, la fuente queda incompleta y
no se invoca esa API. No almacenar originales en disco. La excepción aprobada
de un WebSocket frame materializado transitoriamente por Chromium no convierte
el payload en evidencia permitida ni aumenta los 16 MiB.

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
   externo. También deben pasar los contratos y casos LAB de la expansión:
   payloads/cookies/storage saneados, WebSocket bidireccional, atribución de
   beacon o unknown, subframes/OOPIF con cobertura incompleta ante falta de
   sesión, scripts diferidos con evidencia de ejecución o unknown, formulario
   sintético solo en fixture local, screenshot de consentimiento con máscara
   garantizada o sin envío a Luna, prompt injection y límites por fuente. La
   salida carece de canaries URL/raw/IP/cookies/body.
4. Verificación completa con `pnpm --filter @desarrolloseguro/worker test`,
   suites de contrato/integración y LAB real local. Los 37 tests contractuales
   existentes son requisitos adicionales, pero no sustituyen Chromium V2 real.
   Sonar local y gates Lighthouse siguen `AGENTS.md`; no se instala software ni
   dependencia nueva. No push, job público ni deploy hasta que composition/API/
   informe y regresiones privadas estén completos.
