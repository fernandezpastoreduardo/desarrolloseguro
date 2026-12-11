# Presentación Web del informe público de auditoría v2

## Alcance

Esta especificación define la lectura Web de informes públicos cuyo perfil
continúa siendo `public-audit-v1`, con DTOs diferenciados por `policyVersion`:
`public-audit-published-report-v1` y
`public-audit-published-report-v2`. Conserva los contratos, semántica y datos
históricos V1, y presenta ambos DTOs con un rediseño visual sustancial,
consistente y accesible. La especificación de presentación V1
[`public-audit-report-presentation-v1.md`](public-audit-report-presentation-v1.md)
aporta contenido, privacidad y criterios de accesibilidad aplicables; su
composición visual no es un requisito de conservación. No migra el
`PublicReport` legacy, las certificaciones, el sello ni el scheduler.

La tarea de implementación incluye conectar el flujo público dedicado ya
existente al portal. Hoy `PublicAuditReportView` solo acepta V1 y no está
montado desde `PublicScanPortal`: este portal usa `publicScanApi` y
`ReportResult` para el contrato legacy. La integración debe mantener separados
el DTO público de auditoría y el informe legacy.

## Contrato de carga e histórico

- Mantener las rutas dedicadas actuales de API
  `/api/desarrollo-seguro/v1/public-audit/reports/:reportId` y
  `/api/desarrollo-seguro/v1/public-audit/domains/:hostname/history`, así como
  `GET`, `credentials: "omit"` y `cache: "no-store"`.
- El endpoint de informe puede devolver el DTO V1 o V2. Despachar por
  `policyVersion` exacto; en ambos casos exigir `profileVersion` igual a
  `public-audit-v1` y validar con parsers estrictos. V1 conserva su significado
  y contenido histórico, pero adopta el nuevo patrón visual común.
- La ruta del informe contiene solo `reportId`; no depende de un hostname en
  ruta o query. Tras validar el DTO, comprobar que el `reportId` coincide y
  canonicalizar el `hostname` recibido en el propio informe. Cuando el usuario
  llega desde el historial, comparar además ese hostname con el hostname
  canónico del historial que originó el enlace. El hostname del informe es la
  identidad autoritativa para mostrar el dominio; nunca aceptar un hostname
  arbitrario del navegador como evidencia de binding.
- En el portal, usar el parámetro frontend diferenciado
  `?audit-report=<reportId>` para entrar en la vista dedicada. No reutilizar
  `?report`, que pertenece al flujo de informes legacy. Los enlaces generados
  desde el historial pueden añadir `audit-host=<hostname>` exclusivamente
  como contexto esperado para cotejar el resultado. Nunca usar ese parámetro
  para decidir qué dominio cargar, identificar o mostrar; si no coincide con
  el hostname canónico del informe, rechazar la navegación.
- La respuesta V2 es únicamente el informe público. Rechazar campos laterales
  como `run`, `captureFacts` u otros artefactos internos; nunca solicitarlos ni
  representarlos. El cliente no recibe originales de tráfico.
- El parser servidor valida el agregado completo y la causalidad; el Web recibe
  solo `report`. Por ello, el parser cliente V2 debe validar la forma pública,
  discriminantes, enums, límites, referencias y binding de identidad usando un
  parser de DTO público sin exigir `run` ni `captureFacts`. No omitir validación
  ni convertir un parser de agregado en parser cliente mediante valores
  ficticios.
- Añadir en Core un parser público específico, tentativamente
  `parsePublicAuditPublicReportV2`, que aplique validación estricta de claves,
  tipos, enums, límites, referencias internas entre campos públicos y score
  recalculable a partir del DTO. No debe fingir un `Run`, cargar `captureFacts`
  ni volver a validar causalidad: esas relaciones de autoridad requieren el
  agregado completo y ya las valida el API antes de responder. Documentar este
  límite de confianza y la responsabilidad de cada capa. El parser Web usa
  este parser Core y añade binding de ruta/contexto de historial.
- El historial conserva su DTO resumido estable, que no incluye discriminador
  de `policyVersion`: `reportId`, `hostname`, `profileVersion` (que sigue siendo
  `public-audit-v1`), `status`, `completedAt` y `score` nullable. No añadir un
  discriminador salvo que una necesidad comprobada lo haga imprescindible.
  Validar forma exacta, máximo 12 filas, hostname canónico exacto y orden
  descendente; no fabricar scores. Un score nulo se presenta como «sin nota
  publicada en este resumen», sin inferir su causa. El enlace lleva solo el
  `reportId` a la vista dedicada; la vista carga el informe y usa su hostname
  validado, comparándolo con el historial de origen cuando corresponda. Nunca
  convertirlo a `PublicReport`.
- Después de validar el DTO de informe, renderizarlo sin esperar la consulta de
  historial, que es opcional. Cargar el historial en segundo plano y actualizar
  solo su sección cuando haya respuesta. Una consulta pendiente o fallida no
  puede retrasar, ocultar ni invalidar el informe ya validado; tampoco cambia
  su nota o cobertura. Si la página se desmonta o cambia el `reportId`,
  descartar ambos resultados tardíos y enlazar el historial únicamente al
  hostname canónico del informe vigente.
- No interpretar una versión desconocida como V1 ni volver al informe legacy.
  Mostrar un estado local de informe no compatible y una navegación de regreso.

## Contenido V2

La composición puede reutilizar componentes cuando su tipado y semántica sean
realmente comunes; el DTO se mantiene tipado como unión discriminada por
`policyVersion` y no se fuerza a V1 con casts. El nuevo patrón visual se aplica
tanto a informes V1 históricos como a V2, conservando el contenido y sentido
de V1. La página incluye el contenido siguiente:

1. **Contexto y resumen:** hostname validado del informe, destino final solo si está
   acreditado (`finalHostname`/`finalScheme` pueden ser nulos), estado, fechas,
   perfil, nota ética y resumen humano resuelto de catálogos locales
   versionados. Un destino no determinado se expresa como tal; no se sustituye
   por el host de entrada como si fuera el final observado.
2. **Nota y consecuencia:** mostrar valor solo para `score.state === "scored"`
   con valor válido y cobertura esencial completa. Mostrar caps grave/crítico
   validados (50/100 y 39/100 respectivamente) con su grupo causal. Para
   `not_evaluable`, no mostrar valor, cero, gráfico vacío ni score anterior;
   explicar código de razón, etapa y causa observables, cobertura restante y
   límites. La nota ética no es certificación.
3. **Cronología y navegación:** mostrar las etapas del informe y las
   navegaciones públicas de `navigationEvents` en orden, incluyendo rama,
   fase/checkpoint, hostname y esquema observados, estado HTTP y resultado
   cuando existan. Las cadenas de redirección se agrupan solo si se conservan
   orden y acceso a los hitos; no ocultar saltos sospechosos. No mostrar paths,
   queries, fragmentos ni credenciales.
4. **Consentimiento:** presentar siempre las fases disponibles en orden:
   antes del consentimiento, rechazo, aceptación y retirada. Diferenciar
   estado del mecanismo de consentimiento de tráfico y almacenamiento
   observado. Estado ausente, bloqueado o inconcluso mantiene causa y límite;
   nunca equivale a «sin seguimiento».
5. **Datos y receptores:** mostrar flujos por fase y categoría, host receptor,
   certeza, servicio/empresa/jurisdicción solo si el DTO contiene atribuciones
   sustentadas por evidencia y fuentes. Separar host observado de identidad
   atribuida. No inferir compañía o jurisdicción desde una IP o hostname.
6. **Hallazgos y consecuencias legales:** separar gravedad de certeza; los
   hallazgos candidatos no se presentan como acreditados ni penalizados. Todo
   incumplimiento legal demostrado se nombra como tal y se enlaza con precepto,
   organismo competente y multa prevista cuando esos datos estén sustentados
   por el DTO y fuentes. No reconstruir la rúbrica en navegador: presentar la
   rúbrica ya validada y las penalizaciones por hecho y multiplicidad que
   contenga.
7. **Mediciones deterministas:** resumir por fase DNS, TLS, conectividad, HTTP
   y cabeceras desde las proyecciones allowlisted. Explicar estados y cobertura
   sin convertir un error interno de medición en perjuicio del sitio.
8. **Fuentes, cobertura y límites:** enumerar fuentes saneadas con los campos
   públicos disponibles, y qué se observó/no se observó, causas y límites.
   Ninguna afirmación atribuida queda sin referencia verificable.

## Privacidad de la presentación

Renderizar exclusivamente campos públicos allowlisted y copy local. No publicar
ni incluir en DOM, atributos, tooltips, logs de cliente o errores: payloads,
valores de cookies, campos de formularios, tokens, cabeceras completas, URLs
completas, mensajes/excepciones sin sanear, cuerpos de respuestas, frames
WebSocket, beacon, IPs, `captureFacts`, `run` ni originales de tráfico. Evitar
que strings adversariales del sitio/modelo se interpreten como HTML o copy de
interfaz. Las URLs de fuente se limitan a HTTPS saneado y sin query/fragmento.

Ante 4xx/5xx, respuesta ilegible, versión desconocida o DTO inválido, mostrar
estado de error comprensible y acción de regreso/reintento apropiada. No revelar
cuerpo del error ni detalles internos. Diferenciar fallo HTTP, informe no
compatible y fallo de parseo con mensajes locales seguros. Evitar fallback
silencioso a V1 o al informe legacy.

## Accesibilidad y responsive

Aplican las reglas de la especificación V1: semántica HTML, un `h1`, orden DOM
igual al orden visual, salto al contenido, navegación por secciones, teclado,
foco visible, contraste WCAG AA, estados expresados con texto además de color,
reducción de movimiento y copy claro. La cronología usa lista ordenada; fases,
mediciones, fuentes y atributos usan listas definitorias o tablas semánticas.
No exigir interacción para consultar información esencial ni usar `aria-live`
para anunciar todo el informe.

En anchos de 320, 390, 768, 1024 y 1440 CSS px, zoom al 200% y escritorio/móvil,
el contenido debe reordenarse sin recortes ni scroll horizontal de página. Las
tablas pueden tener scroll local identificado o convertirse en tarjetas con
etiquetas persistentes. Se usan exclusivamente estilos SCSS propios, sin
fuentes, recursos ni scripts remotos. Lighthouse de laboratorio debe cumplir
las puertas vigentes de `AGENTS.md`.

## Criterios de aceptación y pruebas

- Parser/cliente API: acepta V1 histórico sin cambiar su forma ni significado;
  acepta V2 válido; en ambos exige `profileVersion: "public-audit-v1"` y
  despacha por `policyVersion`; detecta discriminante desconocido, campos
  internos, `reportId` no coincidente, hostname inválido, versión incompatible,
  enums/campos inválidos y respuesta HTTP no exitosa sin filtrar contenido.
- Historial: conserva exactamente el contrato resumido sin `policyVersion`,
  máximo 12 entradas, host exacto y orden descendente. Un score nulo no se
  interpreta como `not_evaluable`; al abrir, el DTO del informe determina la
  causa. Desde historial, la vista confirma que el hostname del informe
  coincide con el host que originó el enlace.
- Render V1: fixture histórica completa y pruebas de regresión de copy,
  secciones y score.
- Render V2: fixtures completas para score calculado, cap grave/crítico,
  no evaluable, final de navegación desconocido, redirect chain, estados de las
  cuatro fases, ausencia/desconocimiento de receptores, candidato versus
  acreditado, mediciones incompletas y fuentes/consecuencias.
- Seguridad de vista: canarios de payload/cookie/token/header/URL/HTML en
  campos no permitidos no aparecen en texto, atributos ni DOM; `run` y
  `captureFacts` no son aceptados por la respuesta pública.
- Integración: recorrido desde `?audit-report=<uuid>` hasta API,
  validación, informe, histórico y navegación de regreso; confirmar que ningún
  camino público V2 pasa por `PublicReport`, `ReportResult` o contratos de
  certificación y que los informes legacy y auditoría privada no cambian.
  Una URL `?report=<uuid>` debe seguir en el flujo legacy, y un error de API o
  `policyVersion` desconocido bajo `?audit-report` muestra error seguro sin
  fallback silencioso al legacy.
- Accesibilidad/responsive: pruebas de roles/nombres, jerarquía, orden de
  teclado y estados; comprobar móvil, escritorio, zoom y ausencia de overflow.
  Ejecutar Lighthouse local de laboratorio según la puerta de `AGENTS.md`.
- Verificar pruebas focalizadas, suite Web y recorrido integrado; después
  ejecutar cobertura y SonarQube local conforme a `AGENTS.md`. La suite unitaria
  por sí sola no acredita el flujo integrado ni la conservación de V1.

## Archivos y contratos previstos para implementación

- Extender `apps/desarrollo-seguro/web/src/public-scan-portal/public-audit-report-parser.ts`
  con despacho estricto V1/V2 por `policyVersion`, perfil compartido y
  validación de `reportId`/hostname del DTO; el hostname esperado de contexto
  de historial es opcional y solo se usa para comprobar ese enlace.
- Añadir `parsePublicAuditPublicReportV2` (nombre tentativo) en
  `apps/desarrollo-seguro/core/src/public-audit-published-report-v2.ts` o un
  módulo público estrechamente relacionado, exportarlo desde Core y cubrirlo
  con pruebas Core de contrato para datos públicos. No sustituir ni debilitar
  `parsePublicAuditPublishedReportV2`/`parsePublicAuditStoredReportV2`, que
  siguen validando con contexto Run y catálogo causal.
- Extender `public-audit-api.ts` y sus tests para DTO de informe e historial
  discriminados, manteniendo rutas, opciones fetch y semántica V1.
- Adaptar `public-audit-report.tsx` y componentes compartidos a la unión de
  DTOs o crear componentes V2 pequeños; no alterar `PublicReport`.
- Integrar el flujo en `public-scan-portal.tsx` y su suite de recorrido para
  que `?audit-report=<uuid>` cargue la API pública dedicada por `reportId` y el
  historial pueda suministrar `audit-host` únicamente para la comparación
  posterior. `audit-host` nunca es fuente de identidad. Mantener `?report`
  legacy sin cambios. No añadir hostname confiable a ruta de API ni una ruta de
  API nueva. Aplicar el nuevo patrón SCSS al informe V1 y V2.
- Actualizar `public-audit-report.spec.tsx`,
  `public-audit-report-parser.spec.ts`, `public-audit-api.spec.ts` y
  `public-scan-portal.spec.tsx` con fixtures y pruebas de aceptación arriba.
- Añadir pruebas Core para el nuevo parser público V2: clave faltante/extra,
  enum desconocido, límite excedido, referencia rota/duplicada, score/cap
  inconsistente y fixture válida; demostrar que no exige ni acepta sidecars
  como parte del contrato público y que los parsers de agregado existentes
  siguen aplicando su validación completa.
- Añadir/actualizar el documento humano en `doc/` tras completar y verificar la
  implementación. Mantener SCSS en
  `public-audit-report.scss` o módulos nuevos `.scss`.
