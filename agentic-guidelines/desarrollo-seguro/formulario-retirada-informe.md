# Formulario de solicitud de revisión, rectificación o retirada de informes

Estado: **especificación (sin implementar)**. Origen: dictamen 38 (2026-12-24), sección A, transmitido por la sesión central. El dictamen prevalece sobre las especificaciones anteriores (norma 32).

Convención de esta especificación:
- Los textos marcados como literales son **exactos** del dictamen 38, salvo los que indican otro dictamen.
- Lo que no está redactado en el dictamen se marca **«texto no aprobado»** y no puede publicarse hasta que el desarrollador o el abogado lo aprueben.

## 1. Alcance

- Formulario público para solicitar la revisión de un informe publicado de análisis público (V2 en `/app/v2/`; V1 solo si sigue publicado).
- Cubre: solicitudes de error factual, de rectificación de datos personales, de supresión y de otras revisiones.
- No cubre: el análisis privado de auditoría interna (`internal-audit-*`, `processor-auditor-*`, Grumphya quedan prohibidos por el dictamen), ni la casilla de autorización de la consulta de una URL (dictamen 38, punto 5, fuera de este formulario).

## 2. Rutas y código real (punto de partida)

| Elemento | Dónde está hoy | Uso en este formulario |
| --- | --- | --- |
| Vista del informe | `apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-routes.ts` | `buildReportHref(reportId, hostname)` → `/app/v2/?audit-report=<uuid>&audit-host=<dominio>`. El formulario se identifica con ese mismo par de parámetros. |
| Lectura del informe | `apps/desarrollo-seguro/api/src/public-audit-read-v2/public-audit-v2-read.controller.ts` | `GET public-audit-v2/reports/:reportId` (`Cache-Control: no-store`). Devuelve `NotFoundException` si el informe no existe o es V1. Prefijo global de la API: **no verificado en esta tarea**. |
| Historial | mismo controlador | `GET public-audit-v2/domains/:hostname/history`. |
| Formulario existente de análisis | `apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-request-form.tsx` | Referencia de estilo y de accesibilidad (`label`, `aria-describedby`, `role="alert"`). No se reutiliza su campo como destino de la solicitud. |
| Texto de error de informe inexistente | `public-audit-v2-read.service.ts` (`REPORT_NOT_FOUND`) | Base para «Este informe ya no está disponible.» (sin revelar si existió). |
| Procedimiento interno previo | `agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md` | Causas admitidas y pasos de reproducción. Ver conflictos en §10. |
| Documentación humana previa | `doc/rectificacion-de-hallazgos.md` | Debe actualizarse cuando se implemente (no se toca en esta especificación). |
| Retención actual | `persistence/migrations/085_public_audit_published_reports.sql` (`ds_purge_expired_reports`) | Purga de informes a los 90 días desde su finalización. Ver §9. |
| Informe inmutable | trigger `ds_public_audit_reports_immutable` (migración 085) | El formulario **no** modifica ni retira el informe. |

## 3. Campos del formulario

| Campo | Obligatorio | Regla | Texto visible |
| --- | --- | --- | --- |
| Dominio del informe | sí | Mismo normalizador que el análisis (`normalizePublicAuditHostname`). Se precarga desde `audit-host` si existe. | Dominio o informe afectado (dictamen 39) |
| Enlace o identificador del informe | sí | Debe ser `reportId` UUID válido (`isPublicAuditV2Uuid`) o un enlace `/app/v2/?audit-report=…` | texto no aprobado |
| Motivo | sí | Texto libre, **máximo 2000 caracteres**. Contador visible y rechazo por encima del límite (no truncado en silencio). | Motivo de la solicitud (dictamen 39) |
| Correo de respuesta | sí | Formato de correo válido. Es el único dato de contacto obligatorio. | Correo de contacto (dictamen 39) |
| Nombre o denominación | no | Opcional. | texto no aprobado |
| Declaración de tipo de solicitud | sí | Elegir entre: error factual; rectificación de datos personales; supresión de datos personales; otra revisión. | Tipo de solicitud (dictamen 39); opciones (dictamen 40): «Solicitar corrección por error factual» y «Solicitar otra revisión»; las dos de derechos RGPD: texto no aprobado |
| Verificación de identidad | solo si es derecho RGPD | Ver §4.2. No se exige para error factual. | texto no aprobado |
| Evidencia adjunta | no | Opcional. Se usa solo para la revisión; no se publica ni se reutiliza (procedimiento §Privacidad). | Evidencia adicional, opcional (dictamen 39) |

Prohibido en el formulario: documentos de identidad, contraseñas, datos de terceros no necesarios, rastreadores, scripts de terceros y servicios externos de formularios.

## 4. Reglas de admisión

### 4.1 Error factual
- No se exige titularidad (dictamen 38, 1.b): la corrección depende de la veracidad del error.

### 4.2 Derecho RGPD (rectificación o supresión de datos personales)
- Se exige verificación de identidad **proporcionada** por el solicitante. Forma concreta de la verificación: **texto no aprobado**.
- Plazo: **un mes** (ver §7).

### 4.3 Supresión
- No se retira el informe solo porque lo pida el titular.
- Se pondera: exactitud, interés público y evidencia.
- Si la solicitud afecta al dominio pero no a datos personales del solicitante, **no** es automáticamente un derecho de supresión; se trata como otra revisión.

## 5. Aviso (literal)

Se muestra en el formulario, antes del envío:

> «Las solicitudes serán revisadas conforme a la información disponible y a los criterios de DesarrolloSeguro. Se comunicará el resultado de la revisión cuando se haya podido valorar la solicitud. La presentación de una solicitud no implica la retirada o modificación automática del informe.»

## 6. Acuse de recibo (literal)

Se muestra tras el envío correcto:

> «Solicitud enviada. Se revisará conforme a la información recibida y se comunicará el resultado cuando finalice la comprobación.»

Literal del dictamen 40 (B7). Sustituye al acuse del dictamen 38.

Envío del acuse por correo al solicitante: **texto no aprobado** (plantilla de correo).

## 7. Respuestas de cierre

Toda solicitud identificable recibe una respuesta de cierre. **No es admisible responder solo las estimadas.** Las cuatro respuestas son:

| Resultado | Cuándo | Texto |
| --- | --- | --- |
| Estimada | Se corrige o se retira lo que procede | «Hemos revisado la información aportada y hemos estimado la solicitud. Se ha [corregido el hallazgo / actualizado la clasificación / retirado temporalmente el informe]. La versión revisada queda identificada con fecha [fecha].» (dictamen 39, literal; los corchetes son elecciones de la respuesta) |
| Desestimada | No se aprecia error suficiente | «Hemos revisado la información aportada y no hemos apreciado, por el momento, un error suficiente que justifique modificar o retirar el informe. Esta decisión no impide presentar información adicional o solicitar una nueva revisión.» (literal) |
| Incompleta | Falta información para decidir | «No podemos completar la revisión con la información recibida. Indica, por favor, el informe afectado, el elemento que consideras incorrecto y la evidencia o explicación que permita comprobarlo.» (dictamen 39, literal) |
| Fuera de alcance | La solicitud no corresponde a este cauce | «Hemos revisado la solicitud, pero queda fuera del alcance de este formulario. Este canal permite solicitar la revisión de informes y evidencias publicados por DesarrolloSeguro, no resolver controversias contractuales, comerciales o ajenas al contenido del informe.» (dictamen 39, literal) |

### Plazos
- Sin plazo legal general.
- **Máximo interno: 30 días** desde la recepción.
- Derecho RGPD: **un mes**, prorrogable **dos meses** (lectura del dictamen «prorrogable 2»; el cómputo exacto y el aviso de prórroga al solicitante: texto no aprobado).

## 8. Estado «en revisión» y conservación del informe

- El informe **puede seguir visible** mientras se revisa.
- Con indicios serios de error, puede añadirse esta marca (literal): «Este informe se encuentra en revisión tras una solicitud de rectificación.»
- Suspender o retirar el informe **solo** con riesgo claro de falsedad manifiesta, datos personales indebidos o perjuicio desproporcionado. Esa decisión la toma el desarrollador y queda registrada.
- Nota de implementación: hoy el informe es inmutable (trigger). Mostrar la marca exige una capacidad técnica nueva (ver §11); no se implementa con este formulario sin spec propia.

## 9. Conservación de datos del solicitante

- Correo y motivo: **12 meses desde el cierre**.
- Expediente: mientras sea necesario para defender y documentar la decisión.
- Retención en suspenso (legal hold): solo del expediente afectado.
- Base jurídica: interés legítimo (gestionar solicitudes, corregir informes, integridad del historial). Si es ejercicio de derechos RGPD, obligación legal.
- La política de privacidad debe indicar: responsable, finalidad, base, conservación, destinatarios y derechos. Texto aprobado (dictamen 39, §3, literal), con `contacto@desarrolloseguro.org` como canal de derechos:

> «DesarrolloSeguro tratará los datos facilitados en este formulario, como el dominio, el correo de contacto y el motivo de la solicitud, para gestionar, revisar y responder a solicitudes de corrección, retirada o aclaración de informes, así como para documentar las decisiones adoptadas y defender posibles reclamaciones. La base jurídica será el interés legítimo de gestionar la integridad de los informes y, cuando la solicitud constituya el ejercicio de derechos de protección de datos, el cumplimiento de las obligaciones previstas en el RGPD. Los datos se conservarán durante 12 meses desde el cierre de la solicitud, salvo que exista una reclamación, investigación o deber legal que justifique una conservación adicional. Podrán acceder a ellos los proveedores que presten servicios de correo, almacenamiento o soporte bajo instrucciones de DesarrolloSeguro. Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y los demás reconocidos por la normativa aplicable mediante [canal de derechos].»

[canal de derechos]: `contacto@desarrolloseguro.org`, **confirmado por el usuario**.
- Conflicto con la retención técnica actual (90 días para informes, §2): los datos del solicitante y los del informe tienen plazos distintos. Ver §10.

## 10. Correo y enlace

### Correo
- Destino de la solicitud y de las respuestas: `contacto@desarrolloseguro.org` (dato del dictamen y de la política).
- Mecanismo de envío: propuesta en §16 (SMTP propio del dominio, cliente mínimo sin dependencias). **Decisión pendiente del desarrollador.** No se usa ningún servicio de terceros.

### Enlace del informe (12 meses)
- El enlace de un informe caduca a los **12 meses**, **sin revocación**. Dictamen: compatible con la corrección.
- La caducidad no impide: corregir, retirar evidencia personal, atender una reclamación ni conservar el expediente limitado.
- Respuesta de un enlace caducado (literal): «Este informe ya no está disponible.» No se revela si el informe existió.
- Botón para auditar de nuevo el dominio: admisible. **Texto del botón: texto no aprobado.**
- Estado técnico: hoy la purga es a los 90 días (§2). El enlace de 12 meses no existe en el código. Implementarlo requiere decidir si el informe se conserva 12 meses (cambio de retención) o si solo se muestra un aviso. **Decisión pendiente del desarrollador.**

## 11. Límites técnicos (no cubiertos aquí)

- Retirar o anotar un informe publicado: no existe función; `ds_public_audit_reports` es inmutable.
- Exclusión de dominio: la app no fija `domains.opted_out_at`.
- Registro de casos en base de datos: no existe; la constancia es manual.
- Estas capacidades se especifican aparte antes de implementarse.

## 12. Conflictos resueltos

- **Formulario:** `public-audit-finding-rectification-procedure.md` dice «sin formularios». Decidido por el abogado (dictamen 38, sección A), sustituye esa restricción. Registrado aquí según la norma 32.
- **Plazo:** el procedimiento anterior fija un objetivo de 10 días hábiles y acuse en 5 días hábiles. Decidido por el abogado (dictamen 38): máximo interno 30 días; un mes (prorrogable dos) para derechos RGPD. Sustituye al objetivo de 10 días hábiles.
- **Conservación:** el procedimiento anterior propone 12 meses para correspondencia y constancia. El dictamen lo mantiene para correo y motivo, y añade el expediente y el legal hold. Coincide en el plazo; se amplía el alcance.

## 13. Criterios de aceptación

1. El formulario rechaza un motivo de más de 2000 caracteres y no lo trunca.
2. Una solicitud de error factual se admite sin verificación de identidad.
3. Una solicitud RGPD sin verificación de identidad no se admite y se pide la verificación.
4. Toda solicitud identificable recibe una de las cuatro respuestas de cierre; no existe cierre sin respuesta.
5. La respuesta desestimada usa el texto literal del dictamen.
6. Tras el envío se muestra el acuse literal; el aviso literal aparece antes del envío. El acuse entra en la página ya con el foco (no en una tarea posterior al pintado).
7. El enlace de un informe caducado muestra «Este informe ya no está disponible.» y no revela si existió.
8. El informe publicado no se modifica en ningún caso (trigger intacto).
9. El formulario no carga scripts ni recursos de terceros; no hay rastreadores.
10. Cada respuesta de cierre se registra con fecha de recepción, fecha de decisión y fecha de respuesta.

## 14. Orden de implementación

1. Aprobar los textos marcados «texto no aprobado» (abogado y desarrollador) y la política de privacidad.
2. Decidir el mecanismo de envío a `contacto@desarrolloseguro.org` y el enlace de 12 meses (§10).
3. Página estática del formulario y del aviso en la web (sin lógica de servidor), con pruebas de contenido literal.
4. Validación de campos (dominio, `reportId`, motivo de 2000 caracteres, correo) con pruebas unitarias.
5. Acuse y respuestas de cierre (plantillas aprobadas).
6. Marca «en revisión» y capacidad técnica de anotar el informe (spec aparte, §11).
7. Actualizar `doc/rectificacion-de-hallazgos.md` y `wanna-bes.md` en el mismo commit que cada pieza funcional.

## 15. Fuera de alcance de este formulario

- Casilla de autorización al consultar una URL sin informe (dictamen 38, puntos 5 y 8). Pertenece al formulario de análisis.
- Retirada de cuantías sancionadoras en V1 (dictamen 38, punto 3) y multa de Vueling (punto 4).
- Ocultación de la cifra en HTTP incompleto (punto 6).
- Conflicto abierto: el dictamen 39 lista «Confirmación de autorización, cuando el análisis o la actuación solicitada lo requiera» entre las etiquetas de este formulario. El dictamen 38, punto 5, y esta sección sitúan esa casilla en el formulario de análisis. No se añade a este formulario hasta que el abogado lo decida.

## 16. Envío de correo (backend implementado detrás de bandera; ver §17)

Estado: el cliente y la cola existen en el backend (§17) con la bandera apagada por defecto. Los valores de reintento (§16.5) y el límite de envíos (§17) son **propuestas pendientes de aprobación del desarrollador**. Esta sección no aprueba ningún texto marcado «texto no aprobado».

### 16.1 Principios
- SMTP propio del dominio con un cliente mínimo escrito en el proyecto, **sin dependencias nuevas** (solo `node:net` y `node:tls`; sin cambios en `package.json` ni en el lockfile).
- Sin servicios de terceros de correo transaccional ni de formularios. Si el servidor SMTP lo opera un tercero, debe figurar como destinatario en la política (§9); el dictamen 39 lo prevé y esta propuesta lo exige.
- La solicitud se guarda antes del envío. El correo es una notificación; el registro de la solicitud es la fuente de verdad.

### 16.2 Transporte (TLS obligatorio)
- Solo dos modos: `starttls` (con negociación STARTTLS, puerto de submisión 587) o `implicit_tls` (TLS desde la conexión, puerto 465). No existe modo en claro.
- Si el servidor no anuncia STARTTLS en modo `starttls`, el envío falla **antes** de autenticar: no se envían credenciales ni contenido.
- Certificado: `rejectUnauthorized: true`, verificación del nombre de host y versión mínima TLS 1.2.
- AUTH (PLAIN o LOGIN) solo después de establecer TLS.
- Tiempos: conexión 10 s; sesión completa 30 s. Un timeout es un fallo reintentable (§16.5).

### 16.3 Configuración y secretos
Variables de entorno, sin valores por defecto; si falta una o su valor no es válido, el proceso no arranca y el mensaje de error nombra solo la variable, nunca su valor.

| Variable | Contenido |
| --- | --- |
| `DS_REQUEST_SMTP_HOST` | Servidor de submisión del dominio. |
| `DS_REQUEST_SMTP_PORT` | 587 o 465, según el modo. |
| `DS_REQUEST_SMTP_SECURITY` | `starttls` o `implicit_tls`. Cualquier otro valor impide arrancar. |
| `DS_REQUEST_SMTP_USER` | Usuario de autenticación. |
| `DS_REQUEST_SMTP_PASSWORD_FILE` | Ruta a un fichero con la contraseña. La contraseña nunca va en una variable. |
| `DS_REQUEST_MAIL_FROM` | Remitente del dominio. |
| `DS_REQUEST_MAIL_TO` | Destino de las solicitudes: `contacto@desarrolloseguro.org` (dictamen 38). |

- Las credenciales son un **secreto de despliegue que pone el usuario** en el host (p. ej. bajo `.secrets/`, permisos restrictivos, fuera de Git). El agente no las crea, no las lee y no las escribe.
- El repositorio solo puede contener una plantilla sin valores reales.
- Ningún log, traza, mensaje de error ni respuesta HTTP contiene usuario, contraseña, cabecera de AUTH, host de la sesión ni contenido del mensaje.

### 16.4 Anti-inyección de cabeceras y sobre
- Ningún dato del formulario se copia en una cabecera, salvo `Reply-To`, que recibe el correo de respuesta ya validado con una expresión estricta y como máximo 254 caracteres.
- Cualquier valor que contenga CR, LF o NUL en un campo que llegue a una cabecera se **rechaza** con error de validación; nunca se limpia en silencio.
- El asunto es una plantilla fija sin datos del solicitante.
- `MAIL FROM` y `RCPT TO` salen solo de la configuración. El correo del solicitante nunca es destinatario del sobre.
- Un único destinatario por mensaje.
- Cuerpo en UTF-8 con codificación base64 o quoted-printable; el motivo se trata como texto y no se interpreta. Se aplica escape de punto al inicio de línea (dot-stuffing) y se validan los límites: motivo máximo 2000 caracteres (§3).

### 16.5 Modo de fallo: la solicitud no se pierde
Orden de operaciones:
1. Validar la solicitud.
2. Insertar la solicitud y una entrada de envío (cola de salida) **en la misma transacción**.
3. Mostrar el acuse de recibo (§6) solo después del commit.
4. Intentar el envío desde la cola.

Estados de la entrada de envío: `pending` → `sent`; o `retryable` → (reintento) → `sent`; o `dead` cuando se agotan los intentos o el error no es reintentable. Un estado `dead` **no borra** la solicitud y genera aviso interno.

Clasificación de errores (códigos cerrados, sin host, usuario, asunto ni cuerpo):
- Reintentable: timeout, error de red, 421 y 4xx del servidor. Reintento con espera creciente y tope de intentos. Valores propuestos: esperas de 1, 5, 15, 60 y 240 minutos, 5 intentos; deben figurar en la especificación aprobada, no en valores por defecto del código.
- No reintentable hasta corregir la configuración: STARTTLS ausente en modo `starttls`, certificado inválido, fallo de AUTH, variable de configuración inválida. La solicitud se conserva en cola.
- Idempotencia: la clave es el identificador de la solicitud. Si el servidor cae después de aceptar el DATA, un reintento puede duplicar el correo; esto se acepta y se documenta.

### 16.6 Pruebas exigidas al implementar
1. Una cabecera con CRLF se rechaza y no se abre ninguna conexión.
2. Servidor sin STARTTLS en modo `starttls`: no se envían AUTH ni DATA.
3. Certificado inválido: el envío falla sin enviar contenido.
4. Respuesta 421 o timeout: la solicitud queda `retryable`, no se pierde y el siguiente ciclo la envía una vez.
5. Con centinelas de contraseña, motivo y correo del solicitante, ninguna salida de log los contiene.
6. Una solicitud guardada con fallo permanente de envío sigue existiendo en la base de datos.

### 16.7 Correo interno (dictamen 39, aprobado, literal)
- Asunto: «Nueva solicitud de revisión de informe — [dominio]»
- Cuerpo, en líneas:
  - «Se ha recibido una solicitud de revisión de informe.»
  - «Dominio: [dominio]»
  - «Correo: [correo]»
  - «Motivo: [motivo]»
  - «Fecha y hora UTC: [fecha]»
  - «Tipo: [corrección / retirada / solicitud de derechos / otra]»
  - (línea en blanco)
  - «No modificar ni retirar el informe sin registrar previamente la revisión, la decisión y la evidencia utilizada.»
- Conflicto abierto: el tipo del correo interno tiene cuatro valores distintos de las cuatro opciones de §3 (error factual; rectificación; supresión; otra revisión). Pendiente de unificar.
- Los campos entran en el correo solo tras validación (§16.4).

## 17. Implementación del backend (2026-12-24)

Alcance de este apartado: envío de solicitudes. La interfaz, el cierre y la purga están en el §18. La marca «en revisión» (§8) y el envío de la respuesta de cierre **no** están implementados.

- **Bandera:** `DS_PUBLIC_REVIEW_REQUEST_ENABLED`. Sin valor o `false` (por defecto en código y en `compose.production.yaml`): la disponibilidad responde `200 {"enabled":false}` (siempre registrada, para no dejar 404 en consola ni bajar Lighthouse), el envío `POST` responde `409` con mensaje `deshabilitado` sin escribir nada, sin tocar la base de datos, sin arrancar la cola de correo y sin exigir secretos SMTP. Cualquier otro valor distinto de `true` o `false` impide arrancar.
- **Ruta:** `POST /api/desarrollo-seguro/v1/public-audit-v2/review-requests`. Responde `202` con `{ requestId, status: "received" }` y `Cache-Control: no-store`. Campos admitidos (lista cerrada): `hostname`, `reportReference` (UUID del informe o enlace `/app/v2/?audit-report=<uuid>`), `reason` (máximo 2000 caracteres, sin truncado), `contactEmail`, `requestType` (`factual_error`, `personal_data_rectification`, `personal_data_erasure`, `other_review`), `requesterName` (opcional), `identityVerificationProvided` (obligatorio y verdadero para los dos derechos RGPD), `evidence` (opcional, máximo 2000 caracteres: **límite supuesto por el implementador**, no fijado en el dictamen).
- **Límite de envíos (propuesta):** 5 por hora y cliente, en memoria de un proceso; respuesta `429` con `Retry-After`.
- **Persistencia:** migración `114_public_review_requests` (el número lo fija el encargo; las migraciones 101 a 113 no existen en el repositorio). Tablas `ds_review_requests` y `ds_review_mail_outbox`, y tres funciones `SECURITY DEFINER`. El rol `ds_api` no recibe permisos sobre tablas; el aprovisionamiento concede `EXECUTE` a las tres funciones (dev y producción).
- **Atomicidad:** la solicitud y su entrada de envío se insertan en una única llamada. El acuse se responde solo después.
- **Envío:** cliente SMTP sin dependencias (`node:net`, `node:tls`). Modo `starttls` (587) o `implicit_tls` (465). Sin STARTTLS no hay AUTH ni contenido. Certificado verificado, TLS 1.2 mínimo, AUTH solo tras TLS (PLAIN o LOGIN). Tiempos: conexión 10 s, sesión 30 s.
- **Secreto:** la contraseña llega solo desde `DS_REQUEST_SMTP_PASSWORD_FILE`. El fichero debe ser accesible solo para su propietario (modo sin bits de grupo ni de otros). Si la variable `DS_REQUEST_SMTP_PASSWORD` existe, el arranque se detiene.
- **Cabeceras:** CR, LF o NUL en cualquier valor de cabecera o sobre se rechaza antes de abrir conexión. El motivo va en el cuerpo en base64, nunca en una cabecera. El asunto es la plantilla fija del §16.7.
- **Reintentos (propuesta):** esperas 1, 5, 15, 60 y 240 minutos; 5 intentos. Reintentables: timeout, red, 421 y 4xx. No reintentables (pasan a `dead`, sin borrar la solicitud): STARTTLS ausente, certificado inválido, AUTH fallido, destinatario o remitente rechazado (5xx), mecanismo de AUTH no soportado. Se sigue la lista de estados del §16.5 al pie de la letra; la «conservación en cola» de no reintentables queda resuelta como `dead` sin borrado.
- **Etiqueta interna del tipo:** `factual_error` → «corrección»; los dos derechos RGPD → «solicitud de derechos»; `other_review` → «otra». La opción «retirada» no existe todavía en el formulario: conflicto del §16.7 pendiente.
- **Pruebas:** `apps/desarrollo-seguro/api/src/public-review-request/*.spec.ts` y `apps/desarrollo-seguro/api/src/review-mail/*.spec.ts`. El cliente SMTP se prueba contra un servidor SMTP falso en loopback con certificado autofirmado generado en un directorio temporal. Sin credenciales reales.
- **Pendiente antes de activar en producción:** aprobación de los valores propuestos; montar el secreto de contraseña y las variables SMTP en `compose.production.yaml` (hoy solo se añade la bandera, para no romper la composición sin secreto).

## 18. Interfaz, cierre y purga (2026-12-24)

### 18.1 Interfaz web V2
- Sección al final de la vista del informe (`web/src/public-audit-v2/review-request/`), sin enlace, vista ni ancla nuevos. No se toca V1.
- Se muestra solo si el backend está encendido (`GET public-audit-v2/review-requests/availability`, siempre registrada; responde `{enabled:true|false}`; no consume el límite de envíos). La bandera está **apagada por defecto**: entonces la web hace esa única consulta (`200 {enabled:false}`), no pinta nada, no envía y no descarga el paquete del formulario ni sus textos. Un 404 de una API antigua también deja el formulario oculto.
- Textos en `copy/review-request-copy.ts`, todos aprobados (con el canal de derechos). Los del dictamen 40 (B7): título «Solicitar la revisión o retirada de un informe»; botón «Enviar solicitud»; opciones «Solicitar corrección por error factual» y «Solicitar otra revisión»; tres avisos de fallo, cada uno con su texto: rechazo del servidor («No se pudo enviar la solicitud porque el servidor rechazó el envío…», HTTP 400), límite de envíos («Se ha alcanzado el límite de solicitudes permitido…», HTTP 429) y error genérico (red u otra respuesta: «No se pudo enviar la solicitud. Inténtalo de nuevo más tarde o escribe a contacto@desarrolloseguro.org.»; redacción llana, no está en textos-a-comprobar); y el acuse del §6, con la frase de plazos de protección de datos (dictamen 41, punto 4). El tipo de solicitud es un grupo de botones de opción etiquetado.
- La bandera sigue apagada **hasta que el usuario configure SMTP** (dictamen 40). Las pruebas fijan el valor por defecto en el código y en `compose.production.yaml`; no impiden que quien opera el despliegue la ponga a `true`.
- Dominio y referencia salen del informe abierto. Campos: tipo, motivo, correo y evidencia. Sin casilla. No se pide nombre (etiqueta sin aprobar).
- Los derechos RGPD (rectificación y supresión) **no se ofrecen** en la interfaz: exigen verificación de identidad y ni su forma ni su texto están aprobados. La política remite al canal de derechos.
- Motivo y evidencia: contador «n / 2000», sin truncar; por encima del límite no se envía.

### 18.2 Cierre, retención en suspenso y purga (migración `115_public_review_request_closure`)
- Las ejecuta el responsable con el rol propietario del esquema; la API no tiene permiso sobre ellas:
  - `ds_close_public_review_request(id, resultado, decidido, respondido)`: resultado `accepted`, `rejected`, `incomplete` u `out_of_scope`; exige ambas fechas (la respuesta se envía a mano antes de cerrar) y solo cierra una vez.
  - `ds_set_public_review_legal_hold(id, true|false)`: afecta solo a ese expediente.
- `ds_purge_closed_review_requests()`: a los 12 meses desde el cierre, sin hold, borra motivo, correo, nombre, evidencia y el nombre de host; conserva el expediente (identificador de informe, tipo, fechas y resultado; el host se sustituye por la referencia al informe). Un aviso interno aún sin enviar pasa a `dead` (`request_purged`). La ejecuta a diario el programador de retención (`ds_retention`).
- Cierre automático a los 12 meses (dictamen 41, punto 9): la misma purga cierra **administrativamente** (`closure_outcome = administratively_closed`) las solicitudes sin cerrar de tipo factual o de otra revisión, sin hold. **Rectificación y supresión sin responder nunca se cierran** (quedan abiertas hasta que se responda; decisión jurídica pendiente sobre su plazo). Solo la purga puede usar ese resultado; la función de cierre lo rechaza.
- Fila que queda tras la purga (dictamen 41, punto 8): id, fechas, tipo, resultado, `purge_sha256` (SHA-256 del expediente borrado, calculado antes de borrarlo) y `report_id` (referencia a la versión del informe). Sin texto libre ni dominio.
- Texto de cierre (literal pendiente del dictamen): «La solicitud se cierra sin resolución material por haber transcurrido el plazo interno de conservación y no haberse podido completar la información necesaria. Este cierre no impide presentar una nueva solicitud con información adicional.» Hoy la purga no envía este aviso: el correo del solicitante se borra en la misma ejecución. Pendiente de implementar antes de activar.
- La purga no alcanza las copias que ya estén en el buzón de correo: su borrado es manual.
- El plazo de conservación del expediente sin datos del solicitante («mientras sea necesario») no está fijado y no se purga.
