# Admisión y ejecución pública v1

## Alcance

Especificar T12-C: ejecución de solicitudes públicas de usuario con el perfil
`public-audit-v1`, desde la admisión persistida hasta un informe
`public-audit-published-report-v1` validado y guardado. Se integra con los
contratos de [`public-audit-persistence-api-v1.md`](public-audit-persistence-api-v1.md)
y [`public-audit-published-report-v1.md`](public-audit-published-report-v1.md).

El cambio afecta a solicitudes públicas nuevas, para cualquier dominio
admitido. No cambia la auditoría privada de Grumphya, los informes históricos,
los escaneos programados, la certificación, sellos, rutas legacy ni sus
consumidores. La nota del perfil es ética y no alimenta certificaciones.
Durante T12-C la API puede seguir desactivada: el corte público solo ocurre
después de T12-D/E y sus puertas de extremo a extremo.

## Perfil y admisión

- El perfil de ejecución es el discriminador cerrado `public-audit-v1`, fijado
  por el servidor. El cliente no puede enviar ni sustituir perfil, versiones de
  reglas, fases, parámetros del navegador, herramientas, proxy ni límites.
- Solo se admite el cuerpo cerrado `{ authorized: true, targetUrl }` de la ruta
  definida por T12-A. La ruta valida y normaliza URL/hostname antes de crear el
  trabajo; el hostname normalizado de la URL debe coincidir con el path. No se
  encola un trabajo tras fallo de validación. La ruta HTTP y sus respuestas
  siguen siendo responsabilidad de T12-D.
- La admisión genera un UUID de análisis/job propio, conserva hostname
  normalizado, URL validada, perfil, hora de admisión, estado `queued` y
  progreso inicial. Este identificador es el que usa estado/historial. El
  `runId` y el `reportId` se asocian explícitamente al trabajo y no se deducen
  del hostname.
- Los trabajos públicos tienen una cola y lease identificables como perfil
  público, no se consumen como `domain-v5` ni se convierten en solicitudes de
  certificación. La admisión y las lecturas futuras solo conceden a roles
  mínimos la operación que necesitan. La cola nueva no contiene datos privados.
- Una señal de reintento o lease vencido no crea informes duplicados ni permite
  que un worker con lease perdido publique el resultado de otra ejecución. El
  UUID de análisis identifica la petición; cada intento usa un `runId` nuevo y
  la escritura terminal se condiciona al lease vigente.

## Barrera de aislamiento antes de ejecutar

- La ruta de composición reconoce el perfil antes de construir o invocar
  `CatalogAwareScanExecutor`, `ProcessorAuditorScanExecutor`, el cliente del
  auditor privado o el evaluador `ScanRunInput`/`completeScan` legacy. El
  camino público no obtiene resúmenes, diagnósticos, JWT, scopes, sockets,
  resultados ni errores de la auditoría privada.
- La separación no depende del hostname. En particular, una solicitud pública
  para `grumphya.com` es pública y nunca lee auditoría interna. Una solicitud
  pública para `desarrolloseguro.org` tampoco añade por accidente la evaluación
  interna del registro de procesadores legacy. Los consumidores privados
  conservan sus caminos existentes sin cambios funcionales.
- El trabajo público llama exclusivamente a su processor/executor dedicado y a
  sus dependencias permitidas: runtime coordinador y capturador aislado,
  controles deterministas, registro de fuentes, Luna, rúbrica y store público.
  No accede directamente a Docker ni a sockets de servicios ajenos a esta ruta.
- La cola de certificaciones y el scheduler no cambian de perfil, filtros,
  eventos, worker ni tabla por efecto lateral. Los informes legacy existentes
  se mantienen legibles y no se reescriben.

## Flujo del worker

El processor público ejecuta estas etapas y registra estados/causas con el
contrato `PublicAuditRunV1` y después `PublicAuditPublishedReportV1`:

1. **`target_resolution`**: resuelve y valida DNS, clasificación de direcciones
   y autorización de conexión para el destino introducido y los destinos
   seguidos. Bloquea loopback, redes privadas/link-local, metadatos y destinos
   no autorizados también tras cada redirección. DNS/TLS/conectividad/HTTP y
   cabeceras son observaciones deterministas, nunca una conclusión de Luna.
2. **`navigation` y `capture`**: invoca el runtime aislado de captura con el
   hostname y la URL ya admitida. Redirecciones quedan en una cadena conectada
   que empieza en el hostname solicitado y termina en `finalHostname`. La
   puntuación describe el destino final dentro del informe del dominio
   introducido. El runtime limitado por proxy no tiene egress alternativo.
3. **`consent`**: relaciona captura, estado visual y las ramas de rechazo,
   aceptación y retirada mediante el rendezvous de la misma ejecución. Los
   estados persistidos de API y del informe son `before_consent`, `rejected`,
   `accepted`, `withdrawn`; la fase interna `after_withdrawal` se proyecta como
   `withdrawn`. Una rama ausente/incompleta conserva etapa y causa y no se
   describe como ausencia de receptores.
4. **`deterministic_checks`**: valida los hechos recibidos y ejecuta los
   proyectores existentes de DNS, TLS, HTTP y cabeceras antes de interpretar
   evidencia. Comprobaciones inexistentes o inconsistentes quedan
   `unknown`/incompletas con su causa; no se rellenan con valores por defecto.
5. **`luna_analysis`**: envía a Luna solo la proyección saneada permitida por
   los contratos de Luna y las fuentes registradas. Luna interpreta evidencia,
   puede pedir comprobaciones mediante herramientas de solo lectura y
   destinos/operaciones cerrados, y propone candidatos o hallazgos con
   referencias. El worker valida respuesta, referencias, fase, certeza y
   catálogos; el texto libre del modelo nunca se publica ni ejecuta. Ningún
   valor de cookie, cuerpo, formulario, secreto, original bruto o prompt de la
   página se promueve a entrada confiable. Una herramienta no puede ampliar
   egress, consultar red interna, enviar formularios, comprar, registrarse,
   pagar ni provocar acciones destructivas.
6. **Ensamblaje y publicación**: convierte run, observaciones deterministas,
   interpretación validada, fuentes y evidencia saneada en el DTO completo
   `PublicAuditPublishedReportV1`; valida el DTO mediante
   `parsePublicAuditPublishedReportV1` y después escribe el mismo objeto
   allowlisted en el store dedicado bajo el lease vigente. No pasa por
   `sanitizeScanObservations`, `evaluateVerdict` ni `completeScan` legacy.

Las etapas mantienen orden y timestamps solo cuando el productor los midió.
El processor no infiere duración a partir de timestamps globales.

## Correlación y límites de captura

- La captura se inicia solo para un trabajo público reclamado con lease
  vigente. El mensaje `publicAuditCaptureReady` se acepta una sola vez y debe
  corresponder al `analysisId` del trabajo y al `requestId` del transporte.
  Mensajes duplicados, tardíos, huérfanos o de otra petición abortan la ruta
  pública con causa de protocolo; nunca despiertan otro trabajo.
- La respuesta del capturador valida versión, requestId, hostname, estados y
  run completo antes del siguiente paso. No basta con que Chromium haya
  arrancado: se espera la respuesta final, limpieza y cierre del runtime.
- Se conserva en memoria como máximo 16 MiB de captura total por análisis,
  incluidos los estados de consentimiento y evidencias adicionales. Al
  alcanzar o exceder el límite se detiene/cierra la captura y se marca la
  cobertura incompleta con causa. Se acepta que Chromium pueda materializar
  transitoriamente un frame WebSocket individual grande antes del límite.
- El piloto no guarda tráfico bruto en disco, DB, logs, Luna o respuesta
  pública. La autorización anterior para evaluar custodia futura queda fuera
  del piloto; no crear store de originales aquí.

## Estados, progreso y resultado terminal

- El estado de job es `queued`, `running`, `complete`, `incomplete` o
  `failed`. La distinción coincide con el estado terminal del informe; los
  estados terminales no se vuelven a abrir. El progreso público usa etapas y
  códigos cerrados sin URLs completas, consultas, IP, texto arbitrario ni
  excepciones. El progreso legacy por dimensiones no se reutiliza si no puede
  representar estas fases sin ambigüedad.
- `complete` requiere captura y observaciones esenciales completas, análisis
  validado y persistencia confirmada de informe y sus referencias. Un informe
  técnicamente válido pero con controles esenciales incompletos queda
  `incomplete`, sin cifra. `failed` se reserva a una etapa fallida que impide
  generar informe terminal válido; se guarda una causa allowlisted, sin
  enmascarar etapas posteriores ejecutadas.
- Timeout, cancelación, pérdida de lease, error de bridge, error de fuente,
  error de modelo, fallo de validación y fallo de persistencia conservan la
  etapa precisa, causa y demás estados ya observados. No se registran secretos,
  headers, contenido del sitio ni texto de excepción. Ante pérdida de lease se
  cancela captura/Luna y se prohíbe finalizar desde el worker obsoleto.
- `reportId` solo se publica en estado terminal cuando el DTO pasó el parser y
  la escritura dedicada quedó confirmada. Si el trabajo falló antes de crear
  informe, la consulta de estado devuelve `failed` sin fingir un reportId.
- El score usa la rúbrica versionada: penaliza hechos acreditados una vez por
  consecuencia más grave y evalúa por separado la escala/multiplicidad
  acreditada; incumplimiento legal demostrado es como mínimo grave; grave
  limita la nota a 50 y crítico a 39. La certeza no es gravedad. La cifra se
  omite si falta observación esencial; una sospecha/candidato no se penaliza.

## Cortes de implementación

- **C1 — Contrato de cola pública.** Especificar y probar el job público,
  admisión, estados, UUID, lease, progreso y límites de rol; no cambiar todavía
  el encolado productivo legacy. Migraciones aditivas únicamente.
- **C2 — Processor público aislado.** Crear claim/worker y composition root
  públicos dedicados. Añadir regresiones centinela que prueben que todos los
  perfiles públicos, incluso `grumphya.com`, no llaman al auditor privado,
  catalogador legacy, evaluador ni persistencia legacy. Probar también que
  camino privado actual sigue dando el mismo resultado con sus pruebas.
- **C3 — Ejecución y ensamblaje.** Integrar captura, rendezvous, consentimiento,
  validadores/proyectores deterministas, fuentes y Luna; probar adversarialmente
  IDs cruzados, doble ready, lease perdido, egress bloqueado, entradas
  maliciosas, límites de memoria y etapas incompletas. No cambiar el tráfico
  público de producción.
- **C4 — Persistencia terminal.** Validar y guardar
  `PublicAuditPublishedReportV1` en store nuevo bajo lease, con hallazgos,
  evidencia pública y fuentes atómicamente vinculados al reportId; una sola
  operación SQL bloquea y valida el lease, persiste el informe y finaliza el
  trabajo; si el lease se pierde o hay conflicto, revierte ambas escrituras.
  Solo complete/incomplete crean informes; failed termina con error allowlisted
  y reportId nulo. Probar idempotencia, rollback, retención y ACL mediante
  PostgreSQL real. `ds_public_worker` usa el publisher atómico para éxito y
  una interfaz de fallo restringida que no admite informe/run (no el writer o
  finalizador genérico); `ds_worker` conserva sus permisos privados y no
  obtiene permiso público. Véase
  [`public-audit-c4-atomic-publish-v1.md`](public-audit-c4-atomic-publish-v1.md).
  El lector y API/UI siguen siendo T12-D.
- **C5 — Recorrido conectado sin corte.** Ejecutar admisión de prueba, claim,
  captura LAB, Luna con fixtures, DTO final, PostgreSQL, estado terminal e
  historial completo. Demostrar aislamiento privado y scheduler/certificación
  intactos. Solo tras T12-D/E, gates locales, CI y deploy autorizados se
  habilita el nuevo perfil para todas las solicitudes públicas.

## Criterios de aceptación antes del corte

1. Las pruebas del contrato de admisión rechazan URL/hostname discordante,
   cuerpo extra, selección de perfil y autorización ausente; no generan trabajos
   en la cola legacy. La integración HTTP de esa admisión se verifica en T12-D.
2. La claim pública solo reclama trabajos `public-audit-v1`; ningún worker
   legacy reclama o interpreta un job público y el scheduler no puede hacerlo.
3. Pruebas demuestran ausencia de llamadas y datos privados para `grumphya.com`
   en perfil público y preservación de la suite/contratos privados con
   comportamiento equivalente.
4. Tests de contrato cubren cada etapa y transición completa/incompleta/fallida,
   incluida la causa de cada observación esencial ausente y score null cuando
   falta cobertura esencial.
5. La ejecución correlaciona análisis, request, run y report; rechaza eventos
   de captura duplicados/cruzados y aborta al perder lease. El mismo job no
   puede crear dos resultados terminales diferentes.
6. Fixtures integradas recorren consentimiento antes, rechazo, aceptación y
   retirada; DNS/TLS/HTTP/cabeceras se derivan de evidencia determinista. Luna
   no puede afirmar identidad de servicio/empresa/jurisdicción solo por host o
   IP, ni producir texto público arbitrario.
7. El DTO final pasa el parser estricto, persiste en la tabla/función dedicada
   y se puede leer con el mismo `reportId`; no hay raw bytes ni valores
   sensibles en DB, logs o payloads.
8. Pruebas PostgreSQL prueban rollback ante escritura parcial y ACL mínimas;
   regresiones verifican retención pública de 30 días y máxima de 90 días sin
   purgar ni reescribir informes privados, certificados, sellos o históricos
   legacy fuera de sus políticas actuales.
9. Recorrido integrado muestra etapa, error concreto y estado terminal desde
   admisión hasta informe/estado; el éxito de pruebas unitarias aisladas no
   basta.
10. Documentación humana completa en `doc/`, limpieza correspondiente de
    `wanna-bes.md`, test privado completo, tests de módulo/contrato/integración,
    PostgreSQL, LAB, SonarQube y gates Lighthouse aplicables pasan localmente
    antes de CI, push o deploy.
