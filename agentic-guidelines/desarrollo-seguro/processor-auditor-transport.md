# Transporte local del auditor de processor

## Propósito

Separar la comunicación Unix-socket del cliente que interpreta las respuestas
del auditor. Este corte P4 es una extracción interna y debe conservar el
comportamiento observable actual.

## Límite y contrato

- `ProcessorAuditorTransport` recibe la ruta del socket y los UID/GID
  esperados. Genera un UUID por petición.
- Su operación `request(operation, timeoutMs, signal?)` acepta únicamente
  `read_processor_transparency` y `read_internal_audit_public_summary`, envía
  el protocolo versión 1 y devuelve el objeto JSON recibido o `null` cuando la
  petición no produce una respuesta de transporte válida. Esta validez solo
  exige JSON parseable, framing correcto y `requestId` coincidente; la versión,
  las claves y el esquema de cada envelope son responsabilidad del cliente.
- El transporte comprueba confianza del socket y su directorio, envía una
  línea JSON terminada en LF, limita solicitudes a 1 KiB y respuestas a 70 KiB,
  exige una única línea JSON terminada en LF y espera EOF después de la línea,
  correlaciona exactamente el `requestId`, y cierra socket, temporizador y
  listener de aborto en todos los desenlaces. LF sin EOF vence por timeout.
- Conserva los límites actuales: permisos del socket sin bits para otros;
  directorio propiedad del UID/GID esperados, sin permisos para otros y sin
  escritura para el grupo. El cliente fija el timeout estándar de 8 s por
  defecto, configurable entre 1 y 30 s; el resumen interno usa 120 s fijo. El
  valor no es un parámetro operativo externo al cliente.
- El cliente continúa validando forma y esquema de cada respuesta y conserva
  sus resultados alternativos actuales. El transporte no interpreta
  evaluaciones, dominios, criterios, políticas ni puntuaciones.

## Fuera de alcance

- No cambiar protocolo, límites, timeouts, scopes, habilitación del sidecar,
  fallbacks, logging, telemetría, respuestas públicas ni estados de informe.
- No revelar al usuario final los detalles de transporte ni reclasificar una
  respuesta funcional de `review` como un fallo de transporte.
- No hacer que un fallo del auditor falle o reprograme el análisis público.
- No generalizar este cliente para otros dominios certificados, no tocar
  producción y no desplegar durante P4.

## Criterios de aceptación

1. `ProcessorAuditorClient` conserva su API pública y delega solo el transporte.
2. Las dos operaciones producen los mismos resultados, fallbacks y contrato
   que antes para respuestas válidas y no válidas.
3. Pruebas directas cubren respuestas correctas fragmentadas, correlación,
   permisos/socket no fiable o ausente, error de conexión, timeout, aborto,
   exceso de bytes, JSON/framing inválido y cierre de recursos.
4. Las pruebas de cliente mantienen la validación específica de cada respuesta.
5. Las pruebas del módulo y del cliente conservan los dos recorridos reales
   cliente → socket → servidor. LAB-04 se ejecuta como regresión del flujo
   público UI → persistencia → informe mostrado; no se presenta como evidencia
   de persistencia de la auditoría interna, que requiere un corte integrado
   específico. Ningún criterio legal o regla de informe cambia.
6. Se ejecutan los gates locales requeridos por P4, CI de rama y CI posterior
   a la integración en `main`; el deploy permanece omitido.
