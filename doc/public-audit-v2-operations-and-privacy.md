# Operación y privacidad de las piezas nuevas del motor V2

Guía para quien opera el worker y la API. Describe las banderas, los límites
del lector de políticas de cookies y las reglas de retención y privacidad de
las evidencias. Lo que aún no está implementado aparece como **pendiente**.
Estado a 2026-12-22, sobre `origin/main` (`114ed074`).

Para el mapa de piezas y su estado de conexión, ver
[Motor V2: piezas en curso](public-audit-v2-engine-overview.md).

## 1. Banderas

Las banderas se leen al arrancar. Cualquier valor distinto de `true` o `false`
(vacío incluido, si está definido) hace fallar el arranque antes de abrir
recursos. Ausente equivale a `false` en el código.

| Variable | Qué activa | Código sin definir | `compose.production.yaml` sin definir |
| --- | --- | --- | --- |
| `DS_PUBLIC_AUDIT_V2_READ_ENABLED` | Lectura de análisis V2 en la API | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED` | Solicitud de análisis V2 en la API | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED` | Consumidor de la cola V2 en el worker | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` | Procesador con navegador (solo con el consumidor activo) | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` | Observación tras rechazar (requiere navegador) | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` | Medición sin cookies (requiere navegador) | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` | Lectura de opciones de interés legítimo (requiere navegador) | `false` | `false` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED` | Etapa de rendimiento (requiere navegador) | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED` | Medición de accesibilidad de la portada (requiere navegador). Desplegar coordinador y ejecutor antes de encenderla | `false` | `true` (decisión de la central, 2026-12-25) |
| `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED` | Nota V3 en los informes nuevos (requiere el consumidor; ver abajo) | `false` | `true` (decisión 2026-12-25) |
| `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED` | Publica `scoreV3.dimensions` (privacidad, cumplimiento legal y rendimiento) en los informes nuevos con la nota V3 y observación completa. Sin efecto con la nota V3 apagada | `false` | `true` (decisión 2026-12-25; los informes guardados antes no tienen `dimensions`) |
| `DS_PUBLIC_AUDIT_V2_CONSENT_STAGE_ENABLED` | Captura previa a elegir (snapshot y controles de consentimiento) en la observación del navegador; aún no cambia el informe (requiere navegador) | `false` | `true` |
| `DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED` | Nota propia de Seguridad en los informes nuevos (`securityDimension`). Ver abajo | `false` | `true` (decisión de la central, 2026-12-25) |
| `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED` | La nota global incluye Seguridad (pesos 35/35/10/20) y el informe se escribe con la rúbrica V3. Requiere la nota V3; sin la nota de Seguridad, Seguridad queda no evaluada | `false` | `true` (decisión de la central, 2026-12-25) |
| `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED` | Hechos de transporte (`transport_http_homepage`, HSTS) en el informe V2 (`public-audit-v2-worker-config.ts`). Solo `true` lo enciende | `false` | `true` (decisión de la central, 2026-12-25) |
| `DS_PUBLIC_AUDIT_V2_COOKIE_POLICY_READ_ENABLED` | Recogida de enlaces de la portada y lectura pasiva de la política de cookies dentro de la etapa de consentimiento (requiere navegador). Hasta la pieza 3b-5b solo se valida la bandera; no cambia el informe | `false` | `true` |

Toda bandera de `public-audit-v2-browser-config.ts` se declara en `development-security-worker` y en `development-security-runtime-coordinator` con el mismo valor; el coordinador reenvía las encendidas al contenedor del navegador.
| `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED` | Localizador de consentimiento V2 (mide visibilidad y cobertura de los candidatos a rechazo). La necesitan el coordinador (la reenvía al navegador) y el worker (limitación de ambigüedad) | `false` | `true` (decisión 2026-12-25) |
| `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED` | Mide, en las dos cargas iniciales y sin interactuar, si había un aviso de consentimiento visible, cuándo apareció, si se veía sin desplazarse, qué opciones ofrecía y el orden respecto a las cookies de seguimiento (`consentNotice` del informe). Solo mide: no cambia lo que se acredita, resta ni topa. La lee el ejecutor del navegador, por lo que la declara el coordinador (no el worker); requiere la captura de la etapa de consentimiento | `false` | `false` |

Puntos a tener en cuenta:

- **Discrepancia entre código y compose.** El código trata todas las banderas
  como apagadas si no se definen. `compose.production.yaml` las enciende por
  defecto. Lo que rige en producción es lo que tenga el entorno del servidor.
  No se puede verificar desde el repositorio, así que hay que comprobarlo en
  el servidor antes de afirmar cuál es el estado real.
- **Dependencias.** El consumidor (`WORKER_ENABLED`) es imprescindible para que
  se procese ningún análisis V2. Las banderas de navegador no tienen efecto sin
  él. Las de la API y las del worker son independientes.
- **Piezas sin bandera de entorno.** La captura de aviso, las dos cargas, la
  captura visual de Luna y la lectura de política se activan con opciones de
  llamada apagadas por defecto. Hoy ningún flujo de producción las pasa (ver el
  documento de piezas). La medición sin cookies (C2a) sí tiene bandera de
  entorno, la de la tabla.
- **Qué significa encender cada una.** La bandera de navegador cambia el
  procesador registrado: con ella apagada, el worker procesa solo con mediciones
  de red. La de opciones de interés legítimo abre paneles de la web y no debe
  encenderse sin revisar antes la observación que hace.

### Nota V3 (`DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`)

Con la bandera encendida, cada informe nuevo añade el bloque `scoreV3` (sin `sealAllowed`: el sello no se publica en el MVP). La nota V3 sustituye a la V2 cuando tiene un valor numérico; en los demás casos la nota vigente sigue siendo la V2. Con la bandera apagada el informe no añade el bloque y no cambia. Los informes antiguos no se recalculan.

- `scoreV3.unavailableReason` cierra el motivo cuando no hay nota: `essential_observation_incomplete` (la observación esencial no está completa), `no_evaluable_dimensions` o `v3_input_unavailable` (la entrada de la V3 no se pudo construir). Nunca se publica un valor inventado.
- Con una comprobación de ausencia de aviso pendiente, la nota es **provisional** y no admite sello.
- **Estado en producción.** Desde 2026-12-25 la bandera está encendida por defecto en `compose.production.yaml` (encargo LOTE4B; sustituye la decisión del 2026-12-24). La dimensión de Seguridad sigue sin implementar: la nota V3 no puntúa las cabeceras de seguridad y el informe lo avisa («Rúbrica anterior»). Con la bandera encendida, cada informe nuevo publica `scoreV3` con su nota o con el motivo de ausencia (`essential_observation_incomplete` o `v3_input_unavailable`), y la nota vigente es la V2 cuando no hay nota V3. Con la bandera apagada, los informes nuevos muestran la nota V2 y los informes que ya traen `scoreV3` conservan su nota publicada: la API lee el informe guardado y no consulta esta bandera.
- Con `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED` encendida (encendida por defecto en `compose.production.yaml` desde 2026-12-25; solo tiene efecto con la nota V3 encendida), el bloque añade `dimensions` con el estado de privacidad, cumplimiento legal y rendimiento (`scored` con nota 0-100, `not_applicable` o `not_evaluated`). Sin observación completa no hay dimensiones. La nota, los topes y el resto del bloque no cambian. El parser de F3-1 ya está desplegado, así que el worker puede publicarlas.
- **Alcance del cambio.** Las notas por parte se publican solo en los informes nuevos generados con la bandera encendida. Los informes guardados antes de ese momento no tienen `dimensions` y no se recalculan.
- La API expone `scoreV3` en el informe cuando existe. En el historial, `score` es la nota de `scoreV3` con `methodology: "current"` y la nota V2 con `methodology: "previous"`.

### Nota de Seguridad (`DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED`)

Con la bandera encendida, cada informe nuevo añade `securityDimension` y la fila «Seguridad» de «Notas por partes» muestra «Medida», «No evaluada» o «No aplica». Sin `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED` no suma a la nota global y la pantalla lo dice; con ella (encendida en `compose.production.yaml`) el informe usa la rúbrica V3 y Seguridad pesa 20 en la nota global. Las cookies todavía no se miden, así que la nota es parcial («Provisional»); sin los hechos de transporte se miden como mucho 3 de 6 comprobaciones.

Antes de encenderla hay que desplegar API y web con esta versión: las anteriores rechazan los informes que traen el campo. Para volver atrás se apaga la bandera, sin retirar esa versión de la API ni de la web.

### Textos de la captura de consentimiento

La captura previa a elegir guarda las etiquetas de los botones y los nombres de los controles sin saltos de línea ni sangrías: el texto se colapsa en espacios sencillos y se recorta antes de clasificarlo. Una etiqueta que queda vacía se descarta y el control sigue contando sin nombre. Los textos sirven solo para clasificar y nunca se publican.

## 2. Lector de la política de cookies

La lectura de la política del sitio tiene límites fijos. Son el contrato de
seguridad de la pieza, no parámetros de ajuste.

| Límite | Valor | Fuente en el código |
| --- | --- | --- |
| Tiempo total de la lectura, con redirecciones y navegador | 10 s | `COOKIE_POLICY_PAGE_LIMITS` |
| Peticiones máximas, contando redirecciones | 3 | `COOKIE_POLICY_PAGE_LIMITS` |
| Tamaño máximo del cuerpo leído | 1 MiB | `COOKIE_POLICY_PAGE_LIMITS` y `MAX_COOKIE_POLICY_BYTES` |
| Profundidad máxima de anidamiento del HTML | 256 | `MAX_POLICY_NESTING_DEPTH` |
| Longitud máxima de un nombre de cookie | 256 caracteres, token RFC 6265 | `MAX_COOKIE_NAME_LENGTH` |
| Texto mínimo para considerar la política utilizable | 200 caracteres | `MIN_USABLE_TEXT_LENGTH` |

Reglas de destino (solo lectura de URLs):

- Solo HTTPS, sin credenciales en la URL y sin puertos no estándar.
- Dominio: el mismo sitio, o uno de los CMP reconocidos. Hoy la lista tiene
  dos entradas: `consent.cookiebot.com` (Cookiebot) y `www.iubenda.com` (iubenda).
- Direcciones no públicas rechazadas, tanto en la URL literal como en la
  resolución DNS: privadas, de bucle local, de enlace local (incluida la de
  metadatos de nube) y otros rangos reservados.
- Cada petición es un GET sin cookies, sin cabeceras de sesión y sin cuerpo. Las
  redirecciones las sigue el lector y cuentan en el presupuesto.
- Solo se leen las categorías cerradas: analítica, publicidad, seguimiento,
  mapas de calor y redes sociales, con sus sinónimos. Cualquier otra declaración
  (técnica, funcional, necesaria) se ignora.

Qué guarda y qué no: el lector devuelve nombres de cookie declarados, su
categoría, el recuento y un hash SHA-256 del texto normalizado. No conserva el
texto de la política. La decisión sobre qué se conserva como evidencia está en
la sección 3.

Cuando la lectura no es posible, devuelve un motivo cerrado de no lectura, no
un valor por defecto. Hoy ese motivo no llega a ningún flujo de producción,
porque la lectura pasiva no está conectada.

## 3. Retención y privacidad de las evidencias

Las reglas siguen los dictámenes del abogado y las decisiones del desarrollador
del 2026-12-21. Cuando el dictamen y una decisión previa chocan, prevalece el
dictamen (regla 32 de `AGENTS.md`). Las reglas detalladas están en la spec de
cada pieza; aquí solo se resume.

### Plazos

| Evidencia | Plazo | Estado en `main` |
| --- | --- | --- |
| Capturas de Luna y registro de la llamada sin hallazgo relevante | 30 días desde `observedAt` | **Pendiente.** La constante existe en el núcleo (`PUBLIC_AUDIT_LUNA_VISION_RETENTION_DAYS_V1 = 30`) y el registro calcula `retainUntil`, pero no hay ningún proceso que borre. |
| Evidencias que sostienen un **candidato** publicado | Mientras el hallazgo esté publicado, y después 12 meses | **Pendiente.** |
| Evidencias que sostienen un **incumplimiento acreditado** publicado | Mientras el hallazgo esté publicado, y después 3 años | **Pendiente.** |
| Declaraciones de la política sin consecuencias negativas | 30 días, salvo necesidad justificada | **Pendiente.** |
| Fragmento de la política, URL de origen y fecha de obtención | 30 días | **Pendiente.** El hash SHA-256 del texto se mantiene según la spec. |
| Evidencia de omisión de aviso | Mismos plazos que la tabla de la política | **Pendiente.** |

Notas:

- Los plazos de 12 meses y 3 años son posteriores a la publicación del
  hallazgo. La spec todavía debe concretar qué ocurre con esos plazos si un
  hallazgo se retira. Hoy no existe capacidad de retirada ni de reemisión de
  informes publicados.
- Existe un almacén de evidencias de la V1 con una función de purga
  (`purgeExpired`), pero ningún flujo de producción lo llama. No es un proceso de
  purga conectado para V2.
- El purgado del almacén respeta el régimen de retención por evidencia, guardado en la
  tabla `ds_public_audit_evidence_retention` (migración 095; spec
  `public-audit-evidence-retention-v1.md`, sección «Registro de retención por evidencia»). Una
  evidencia publicada sin retirar, o con conservación excepcional activa, no se borra. Sin fila, el
  purgado usa el plazo de 30 días de la captura (decisión del desarrollador, 2026-12-22).
- Publicar un informe registra en la misma transacción sus evidencias citadas. La clase
  (candidato o acreditado) se deriva del informe. Hoy la lista de evidencias que se pasa es vacía
  hasta que exista la escritura de evidencias en el flujo V2 (LV7). Retirar, retener y levantar
  existen como funciones internas auditadas, sin ruta ni pantalla en producción.
- Para V2 hay módulos puros de decisión (`public-audit-luna-evidence-retention-v1.ts`,
  `public-audit-luna-evidence-erasure-v1.ts`, `public-audit-luna-legal-hold-lift-v1.ts`
  y `public-audit-luna-legal-hold-review-v1.ts`). Sus pruebas los cubren, pero
  ningún flujo de producción los llama.

### Acceso, borrado y enmascarado

- **Acceso interno.** Solo personal autorizado accede a las capturas y a los
  fragmentos. **Pendiente:** no hay control de acceso implementado para las
  evidencias V2 en `main`.
- **Borrado a solicitud.** Se borran a solicitud, salvo que haya una reclamación
  abierta sobre el hallazgo. **Pendiente:** no hay procedimiento técnico para
  el borrado a solicitud.
- **Enmascarado de datos personales.** Existe el módulo de enmascarado
  (`public-audit-luna-evidence-masking-v1.ts`, versión `2.3.1`). Elimina el
  userinfo de las URL (`usuario:clave@`, correos en el userinfo) sin dejar
  etiqueta: `https://usuario:clave@example.com/politica` queda como
  `https://example.com/politica`. Sustituye los
  correos por `[CORREO ENMASCARADO]`, los teléfonos por `[TELÉFONO ENMASCARADO]` y
  los números de nueve cifras sin contexto telefónico por
  `[DATO NUMÉRICO ENMASCARADO]`. Un número de nueve cifras solo se trata como
  teléfono si va precedido de «tel.», «teléfono», «móvil», «mobile», «llamar»,
  «phone», «telephone» o «WhatsApp» (o «fax») vinculado al número. Los números
  técnicos que la evidencia necesita se declaran y no se sustituyen. Los DNI y
  NIE solo se enmascaran si van precedidos de «DNI», «NIF», «NIE», «documento
  nacional de identidad», «número de identidad de extranjero» o «documento»,
  con el formato que corresponde (8 cifras o X/Y/Z más 7 cifras, más letra); el
  DNI se sustituye por `[DNI ENMASCARADO]` y el NIE por `[NIE ENMASCARADO]`,
  etiquetas fijadas por el dictamen jurídico n.º 15, que sustituyen a la etiqueta
  de datos personales previa. Pueden llevar espacios, puntos o
  guiones entre grupos de dígitos (un único tipo) y antes de la letra
  (`DNI 12.345.678-Z`); el NIF de empresa no se enmascara. Un número sin ese
  contexto no se enmascara como DNI. Nombres,
  direcciones y otros datos personales no se detectan en texto libre; el
  enmascarado reduce datos evidentes y no garantiza anonimización. **Pendiente:**
  el módulo todavía no está conectado al guardado de evidencias V2.
- **Conservación excepcional.** Si una reclamación o una necesidad probatoria
  justificada afecta a una evidencia, esta queda en conservación excepcional: no
  caduca por el paso del plazo ordinario ni por cerrar una incidencia, y su
  revisión vence cada seis meses. Solo una decisión autorizada la levanta, con
  motivo y fecha de revisión jurídica. Los módulos registran la decisión de
  levantar, mantener o revisar y cada revisión semestral, pero aún no escriben en
  ningún almacén. El levantamiento no borra la evidencia por sí mismo.

Mientras estos puntos estén pendientes, las piezas nuevas no deben conectarse
a un flujo que guarde capturas o fragmentos en producción.

Nota sobre la tabla de plazos: los módulos de decisión de la lista anterior
existen en el worker, pero hoy no escriben en ningún almacén. Por eso las filas
de la tabla siguen marcadas como pendientes.

## 4. Luna (cuando se conecte)

La petición a Luna va a la API de OpenAI. Al conectarla:

- Las capturas salen del worker hacia un tercero. Hace falta una clave de API de
  pago, la salida de red del worker hacia ese servicio y una decisión de
  privacidad sobre el envío de capturas. Esas decisiones aún no están tomadas.
- Las reglas de retención y de privacidad de la sección 3 deben estar
  implementadas antes de conectar Luna.
- Un fallo de Luna no debe convertirse en un resultado por defecto. Debe quedar
  como fallo cerrado con su motivo.

## 5. Antes de activar una pieza nueva

Lista mínima de comprobación, por pieza:

1. Su spec en `agentic-guidelines/desarrollo-seguro/` está aprobada y sus
   decisiones pendientes cerradas.
2. Sus pruebas pasan en local, incluidas las de Chromium o PostgreSQL si aplica.
3. Su bandera está documentada en la tabla de la sección 1 y su valor por
   defecto en `compose.production.yaml` coincide con lo decidido.
4. Si guarda evidencias, las reglas de la sección 3 están implementadas.
5. El diagnóstico de fallos devuelve un motivo cerrado y seguro.

## 6. Nota provisional por HTTP sin cifrar (informe incompleto)

Cuando la observación esencial no está completa y el informe tiene un hallazgo
técnico acreditado de «HTTP sin cifrar» respaldado por una respuesta HTTP 2xx de
la portada, el veredicto muestra el aviso «Nota provisional…» con el texto
aprobado. El aviso no tiene sello de conformidad y la nota no entra en
rankings, comparativas ni medias. Spec: `agentic-guidelines/desarrollo-seguro/public-audit-v2-provisional-note-http.md`.
Pendiente de decisión de producto: con observación incompleta el motor no
calcula número, así que el aviso aparece sin cifra de nota.
