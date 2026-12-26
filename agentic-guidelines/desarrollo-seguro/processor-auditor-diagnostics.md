# Diagnóstico categórico del auditor interno

> **Sustituido (2026-12-26, decisión del usuario):** lo público muestra solo día y resultado global, sin criterios ni
> diagnóstico. Manda [`public-audit-v2-private-review.md`](public-audit-v2-private-review.md), sección «V1».
> Lo que sigue describe la presentación anterior.

## Propósito

Conservar por separado el resultado de ejecutar el auditor interno y el resumen
de criterios que se muestra junto al informe. Un error del socket, del cliente o
de una lectura interna no debe perder la causa operativa al convertirse en un
resumen `review`. El diagnóstico categórico se muestra en el resumen interno ya
existente de `/app`, junto a los 14 criterios. El informe de Grumphya es
consultable públicamente y el desarrollador acepta esta visibilidad.

## Alcance de este corte

- Versionar a v2 solo el protocolo privado Unix-socket de lectura de la
  auditoría interna. `read_processor_transparency` conserva su v1 sin cambios.
- Transportar el resultado de ejecución como una unión discriminada:
  `completed` o `failed`, con `completedOperations`, `totalOperations` y el
  `reasonCode` allowlistado cuando falle. Puede incluir `failedOperation` solo
  como uno de los siete nombres de recurso permitidos.
- Representar por separado fallos locales de transporte: socket inaccesible,
  timeout, cancelación y respuesta/protocolo inválidos. Nunca tratarlos como una
  razón del auditor ni como un resultado de evaluación.
- Registrar en el worker un evento JSON categórico con `requestId`, etapa,
  resultado, recuento y código. No incluir excepciones crudas, cuerpo del socket,
  evidencia, URL, cookies, credenciales, cabeceras ni datos de cuenta.
- Persistir, junto al resumen inmutable del informe de `grumphya.com`, un objeto
  diagnóstico independiente con etapas, resultado, recuentos y códigos
  allowlistados. El endpoint público de informes lo devolverá solo para
  `grumphya.com` y `/app` lo mostrará en el resumen del auditor. El desarrollador
  acepta que quienes consulten ese informe también podrán ver esos códigos.
- No incluir identificadores de solicitud, IDs de trabajos, texto de errores,
  nombres de recursos fuera del enum, URL, credenciales, cookies ni contenido en
  el dato persistido o en la interfaz.
- Mantener sin cambios los 14 resultados legales y sus puntuaciones. El
  diagnóstico operativo no cambia ni sustituye ningún estado de criterio.

## Fuera de alcance

- Cambiar criterios, evidencias, resultados jurídicos o política de certificación.
- Crear otra vista o mecanismo de autenticación: se usa el resumen actual de
  `/app`, según decisión del desarrollador, y su visibilidad pública es
  conocida y aceptada.
- Exponer diagnósticos operacionales a informes de dominios ajenos o a
  `desarrolloseguro.org`.
- Convertir una ejecución incompleta o un error del proveedor en incumplimiento
  legal, en resultado superado o en un fallo global del análisis público.
- Resolver aquí la causa de una ejecución histórica concreta de producción; eso
  requiere su diagnóstico correlacionable.

## Reglas del protocolo

- El resultado del runner permite solo `completed` y `failed`. `completed` es
  una ejecución técnica, no una garantía de que los 14 criterios sean
  superados; el resumen puede ser `review` por evidencia incompleta. No se
  inventa un tercer resultado que el runner no produce.
- `reasonCode` de runtime queda limitado a los códigos existentes:
  `internal_audit_resource_unavailable`, `internal_audit_resource_invalid`,
  `internal_audit_operation_not_authorized`, `internal_audit_auth_failed`,
  `internal_audit_attestation_invalid`, `internal_audit_evidence_stale`,
  `internal_audit_cancelled` e `internal_audit_run_failed`.
- El servidor puede añadir únicamente `internal_audit_disabled` si el runtime
  está desactivado; no lo atribuye al runner ni a los criterios. Si el auditor
  está apagado antes de leer `AUDIT_SCOPES`, el total configurado es desconocido
  y se persiste como `null`; no se comunica el inventario base como si se hubiera
  configurado para esa ejecución.
- `transportFailureCode` queda limitado a
  `socket_unavailable`, `timeout`, `cancelled`, `response_invalid` y
  `protocol_version_unsupported`, `request_configuration_invalid`. Es
  independiente de `reasonCode`.
- Las respuestas deben usar versión nueva y validar claves exactas, `requestId`,
  límites enteros de `completedOperations`/`totalOperations` y consistencia del
  discriminante.
- `completed` incluye un resumen válido y exige que todas las operaciones
  declaradas estén completas. El resumen mantiene su propio estado `complete` o
  `review`.
- `failed` no incluye resumen; requiere `reasonCode` de lista cerrada y conserva
  el número exacto de operaciones completadas. `failedOperation`, si existe,
  pertenece al enum de recursos interno. En `internal_audit_disabled` puede
  tener `totalOperations: null` cuando no existe runtime que resuelva los scopes;
  los demás fallos de runtime requieren el total observado.
- Un fallo local del cliente produce un código de transporte independiente; no
  se transforma en un diagnóstico del runtime. Si el transporte impide conocer
  el progreso o el número de operaciones configuradas, los campos
  correspondientes son `null`, no `0` ni un total supuesto.
- Respuestas de una versión anterior, envelopes incoherentes o datos fuera de
  límites producen `response_invalid` o `protocol_version_unsupported`, nunca
  una respuesta de éxito ni una explicación inventada.

## Criterios de aceptación

1. El socket transmite el resultado real del runner, incluidas finalización,
   fallo temprano/medio/tardío, código categórico y contador.
2. El cliente conserva por separado errores de socket, timeout, cancelación,
   versión, correlación, framing y esquema.
3. El worker registra el evento seguro con correlación de solicitud y sin valores
   sensibles ni texto libre de excepciones.
4. Solo el informe de `grumphya.com` puede llevar el diagnóstico; el parser y la
   base de datos rechazan este campo para cualquier otro hostname. Los códigos
   permitidos sobreviven persistencia y lectura.
5. La API devuelve el diagnóstico separado del resumen. `/app` lo muestra junto
   al estado interno; un resultado de transporte desconocido no inventa un
   contador ni se presenta como error del auditor.
6. Tests independientes cubren contrato, socket, worker, persistencia, API y
   UI; el recorrido integrado cubre runner simulado → socket → worker →
   persistencia → servicio API → `/app`, y compara los 14 criterios persistidos
   con los devueltos.
7. Los resultados legales no cambian. Los informes de dominios ajenos y de
   `desarrolloseguro.org` no reciben el diagnóstico ni cambian su DTO.

## Verificación requerida

Ejecutar por lotes las suites independientes de contrato, socket, worker,
PostgreSQL y API; luego el recorrido integrado completo. Antes del push, repetir
calidad, cobertura, PostgreSQL, E2E, LAB-01/LAB-04, Lighthouse, SonarQube y
escaneo Trivy según `stabilization-and-modularization-plan.md`. No desplegar en
P4.
