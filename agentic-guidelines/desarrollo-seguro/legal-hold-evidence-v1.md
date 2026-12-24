# Retención legal unificada (legal hold) v1 (LH1)

## Estado

**Especificación previa a código** (norma 6 de `AGENTS.md`). No autoriza implementación hasta que:

1. el abogado responda las preguntas de la sección 9 (la decisión jurídica prevalece, norma 32);
2. el desarrollador resuelva las decisiones de la sección 8.

Decisión del desarrollador (2026-12-24): **un único mecanismo de retención legal** (hold) aplicable a la evidencia forense TLS (TLS-E), a los informes con evidencia publicada y al hold de logs.

**Dictamen 35 (abogado, 24/12/2026, prevalece por la norma 32).** Recogido íntegro en [`legal-dictamen-35.md`](legal-dictamen-35.md). Cierra la pregunta 6.a (inicio de los 12 meses). Sus puntos 2 (IP condicionada), 5 (orden host antes que texto de política, para Caddy) y 6 (pendiente de la lista de preguntas al abogado) afectan a LH1; el resto (GA, W4, R1, PL1, L1/L3) no se aplica aquí.

**Dictamen LH1 (abogado, 24/12/2026, prevalece por la norma 32).** Recogido íntegro en [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md). Aplica los puntos 6.b, 6.c, 8.a, 8.b y 8.c. Cierra las preguntas 6 (salvo 6.a) y 8. Prioridad de LH1 y R1 por debajo del bug de informes incompletos.

**Dictamen 34 (prevalece, norma 32).** Recibido del coordinador y aplicado en la sección 4.3 (logs), 4.2 (informes) y en las preguntas 6, 8 y 9 de la sección 9. **El texto del dictamen 34 no está en `agentic-guidelines/`** (búsqueda por nombre y contenido sin resultados). Hay que incorporarlo al repositorio, como exige la norma 32, antes de implementar. Hasta entonces, esta spec refleja la comunicación recibida y no el texto literal del dictamen.

Sin código de producto en esta tarea. Ningún punto de esta spec decide por el abogado: lo marcado como «pendiente de dictamen» queda abierto.

### Fuentes verificadas en el repositorio

- `public-audit-tls-certificate-forensics-v1.md`: TLS-E, conservación a 90 días, «reclamación» no implementada (sección Límites).
- `apps/desarrollo-seguro/persistence/migrations/095_public_audit_evidence_retention.sql`: registro de evidencias con `hold_status` (`active`/`lifted`), eventos inmutables. Solo lectura.
- `apps/desarrollo-seguro/persistence/migrations/100_tls_certificate_forensics.sql`: `ds_purge_tls_certificate_forensics_v1(p_now)` borra `expires_at <= p_now` **sin excepciones**.
- `apps/desarrollo-seguro/persistence/src/retention-scheduler.ts`: ejecuta en cada ciclo las tres purgas y notifica un único fallo (`retention_cycle_failed`).
- Rama `nodo/R1` (commit `dc9e1056`, migración `103_public_audit_report_retention.sql`, spec `public-audit-report-retention-v1.md`): **no está en `nodo/D2b`** (no es ancestro ni descendiente). Léase sin modificar. Ver sección 4.2.
- `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`, §5 «Logs persistentes»: régimen provisional con finalidad, plazo máximo, acceso restringido, cifrado, hash, separación de logs operativos y evidencias, eliminación automática y ausencia de secretos. «Ausencia de dictamen no autoriza conservar indefinidamente.»
- `legal-privacy-notice-and-policy.md`, §1: el access log de Nginx va a stdout con `json-file`, sin rotación ni plazo; incluye URI completa con query y la IP del proxy.
- `public-audit-evidence-custody-v1.md`: custodia de originales **aplazada**; no autoriza almacenamiento en el piloto.

**Hallazgo de fuentes.** No existe en `agentic-guidelines/` una especificación de «hold de logs» con ese nombre. Lo más cercano es el §5 del dictamen 24 (régimen provisional sin hold) y el §1 de la política de privacidad (logs sin plazo). Esta spec trata los logs como tercer ámbito del mismo mecanismo y deja su alcance abierto (sección 9, pregunta 8).

**Hallazgo de fuentes (dictamen 32).** Las specs TLS citan el «dictamen 32» como fuente de la conservación selectiva, pero **no hay ningún fichero de dictamen 32** en `agentic-guidelines/`. La norma 32 exige que los dictámenes se recojan allí. Se pide al abogado o a la persona responsable de la documentación que lo aporte.

## 1. Objetivo y alcance

Un solo mecanismo que, cuando hay un caso que lo justifica, **impide la purga** de la evidencia afectada, conserva una **copia protegida, cifrada y con hash** de lo necesario, **registra cada acceso con su motivo** y **elimina la copia** al levantar el hold.

Ámbitos (`scope_kind`), cerrados:

| `scope_kind` | Qué queda retenido | Fuente que se protege |
|---|---|---|
| `tls_forensics` | Filas de `ds_tls_certificate_forensics` ligadas al caso | Migración 100 |
| `public_report` | Informe con evidencia publicada, su registro de evidencias y los datos del run asociado | Migraciones 085, 095 y 103 (R1) |
| `server_logs` | Conjunto acotado de registros del log operativo seleccionado por el caso | Log de Nginx/Docker (sin BD; pendiente, ver sección 9) |

Fuera de alcance:

- No cambia el `legal_hold` de Luna (LV5b/LV5c, `public-audit-v2-luna-vision.md` §8.1 y §8.2). Se trata en la sección 4.4.
- No cambia la custodia de originales (aplazada).
- No amplía el producto, no toca `/app/`, la auditoría privada, Grumphya ni otros servicios (norma 32).
- No publica nada: el hold es solo interno. Ningún endpoint de API, informe o interfaz lee el registro (criterio de aceptación AC-10).

## 2. Requisitos (decididos por el desarrollador)

| Id | Requisito | Qué significa en esta spec |
|---|---|---|
| R1 | Copia protegida | Al activarse el hold se crea una copia del material afectado en un almacén de retención. La copia, y no la fuente, es lo que se conserva durante el hold. |
| R2 | Cifrada | Cifrado autenticado con clave de datos (DEK) envuelta por una clave de cifrado (KEK) que vive fuera del repositorio, de la base de datos y de los contenedores de aplicación (mismo criterio que la custodia). Algoritmo propuesto: AES-256-GCM, a validar por la persona revisora de ciberseguridad. |
| R3 | Con hash | `sha256_plain` (serialización canónica del material en claro) y `sha256_cipher` (texto cifrado). Ambos se verifican tras la escritura, en cada lectura y antes de la eliminación. |
| R4 | Registro de accesos y motivo | Cada operación sobre el hold (colocar, leer, verificar, revisar, levantar, eliminar copia) añade un evento con actor, instante, motivo no vacío y resultado. Tabla de eventos inmutable (mismo patrón que `ds_public_audit_evidence_retention_events`). |
| R5 | Solo lo relacionado con el caso | La copia contiene únicamente los elementos vinculados al `case_ref`. Una selección por criterio explícito, no un volcado de tabla. Se registra el recuento de elementos y de los descartados. |
| R6 | Eliminación al levantar | Al levantar el hold se elimina la copia (criptográficamente: destrucción de la DEK y borrado del texto cifrado) y se verifica su ausencia. El levantamiento **no** borra la fuente por sí mismo: la fuente la decide su purga ordinaria (dictamen 14 §7). |

## 3. Modelo de datos (propuesta, sin migración todavía)

Tres tablas nuevas y una función de comprobación. Nombres provisionales.

- **`ds_legal_holds`**: `hold_id uuid` (pk), `scope_kind text` (de la sección 1), `scope_key text` (referencia opaca: id de fila TLS, `report_id`, identificador de rango de log), `case_ref text` (identificador opaco del caso, sin datos personales), `status text` (`active`, `lifted`), `reason text` (1–500 caracteres), `placed_at`, `placed_by text` (identificador de la persona autorizada), `legal_review_date date` (obligatoria al levantar), `lifted_at`, `lift_reason text`, `next_review_due date`. Restricción: un solo hold `active` por (`scope_kind`, `scope_key`).
- **`ds_legal_hold_items`**: `hold_id`, `item_kind` (catálogo cerrado por `scope_kind`), `item_key` (opaca), `sha256_plain`, `sha256_cipher`, `copy_ref` (referencia al texto cifrado), `copied_at`, `deleted_at`.
- **`ds_legal_hold_events`**: `id bigint` identidad, `hold_id`, `event_type` (`placed`, `copy_verified`, `read`, `reviewed`, `lifted`, `copy_deleted`, `integrity_failed`), `actor text`, `reason text` (no vacío para `read` y `lifted`), `result text` (catálogo cerrado), `occurred_at`. Triggers `BEFORE UPDATE OR DELETE` que lanzan excepción, como en 095.
- **Función `ds_legal_hold_blocks_v1(scope_kind text, scope_key text) RETURNS boolean`**: `true` si hay un hold `active` o si existe un hold en 095 `active` aplicable (ver 4.4). Es la única comprobación que usan las purgas.

Ubicación de la copia cifrada: **pendiente** (sección 8, decisión A).

Numeración de migración: la siguiente libre tras las ya aplicadas. En `nodo/D2b` existen hasta la 100; la 103 está solo en R1, sin integrar. La migración de LH1 se numerará al implementar, **después** de cerrar la 103 (sección 4.2). No se edita ninguna migración ya existente (095, 100, 103): los cambios de comportamiento van en migraciones nuevas con `CREATE OR REPLACE`.

## 4. Integración con las purgas

### 4.1 TLS-E (migración 100)

Hoy `ds_purge_tls_certificate_forensics_v1(p_now)` borra `expires_at <= p_now`. Con LH1 borra `expires_at <= p_now` **y** no tiene hold `active` sobre esa fila (`scope_kind = 'tls_forensics'`). El planificador no cambia de firma (`runTlsCertificateForensicsPurge`).

### 4.2 Informes con evidencia (migración 103 de R1)

R1 excluye de la purga los informes con registro de evidencia publicada (`ds_public_audit_evidence_retention`). Eso **no basta** con el hold:

- **Hueco 1 (confirmado en el texto de R1 103):** `ds_purge_expired_reports` borra `ds_scan_metrics`, `ds_check_results` y `ds_scan_runs` con `completed_at < cutoff` **antes** de comprobar los informes. Un informe conservado pierde sus comprobaciones y métricas del run. Si esas filas forman parte de la evidencia, la conservación es parcial.
- **Hueco 2:** el hold de un informe debe bloquear también la eliminación de su run (`ds_scan_runs`), de sus `ds_check_results` y de sus `ds_scan_metrics`, o declararse explícitamente que no lo son (pregunta 7).
- **Hueco 3:** R1 no define qué ocurre con una evidencia que tiene hold pero aún no está publicada (`report_id` nulo). Con LH1, el hold se coloca sobre el `scope_key` del informe, no de la evidencia.

Propuesta: la migración de LH1 sustituye ambas funciones de purga por versiones con `ds_legal_hold_blocks_v1('public_report', report_id)` y excluye también sus runs. **Requiere que R1 esté integrado o revisado primero**; no se modifica R1 en esta tarea.

**Plazos según dictamen 34 (sustituyen la exclusión indefinida de R1):**

- Informe público: máximo **12 meses**.
- Evidencia detallada (captura, registros de comprobación y su contenido): máximo **90 días**. Después solo se conserva un **resumen con fecha, resultado y hash**.
- Un hold `active` sobre el informe suspende estos plazos mientras dure (sección 4.6).

Consecuencia para R1 (103): su exclusión indefinida de informes con evidencia publicada **contradice** el dictamen 34. La migración 103 **no debe integrarse tal cual**: hay que revisarla para aplicar la retención por fases (detalle a 90 días, resumen a partir de ahí, informe a 12 meses). Esto es una decisión de conservación del abogado que prevalece; no se modifica R1 en esta tarea. **Plazo de 12 meses (dictamen 35, punto 1; cierra la pregunta 6.a).** Los informes públicos se conservan durante un máximo de 12 meses desde su publicación o hasta que sean sustituidos por una versión posterior, lo que ocurra antes. La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.

**Al cumplirse los 12 meses (dictamen LH1, 6.b).** El informe deja de estar publicado. El resumen público se elimina o se sustituye por una referencia mínima de archivo. Internamente puede conservarse el identificador, la fecha, el resultado, la versión de reglas y el hash; esa copia queda fuera de la API pública y con acceso restringido. Texto de archivo interno: «Informe retirado de publicación por finalización del plazo de exposición pública. Se conserva únicamente la información mínima necesaria para acreditar su existencia, integridad, versión y resultado histórico.» Si existe reclamación, investigación o legal hold, la parte afectada se conserva en un expediente separado, no como informe público ordinario.

**Clasificación histórica (dictamen LH1, 6.c).** Los plazos de 12 y 36 meses por clase no se mantienen automáticamente. Una clase «acreditado» no crea por sí sola 36 meses. Un expediente acreditado puede conservarse más tiempo solo con reclamación, investigación, defensa de derechos o legal hold documentado. La clasificación histórica candidato/acreditado puede mantenerse internamente cinco años como registro de auditoría, sin conservar la evidencia cruda por defecto.

### 4.3 Logs (sin purga implementada)

No hay purga de logs en el repositorio hoy (política §1: access log de Nginx sin rotación). Según dictamen 34:

**Plazo ordinario.** Registros activos, rotados y de sistema: **máximo 30 días**, salvo incidencia, reclamación, investigación o deber legal documentado. Esto es un plazo máximo que el sistema debe aplicar; la configuración actual de `json-file` sin límite lo incumple y es trabajo de implementación (LH1-9).

**Base jurídica y tratamiento de campos (dictamen LH1, 8.a).** Base ordinaria: interés legítimo (art. 6.1.f RGPD) para seguridad, diagnóstico, prevención de abusos, disponibilidad y defensa frente a reclamaciones, con ponderación documentada, minimización y limitación del plazo. Tratamiento: IP truncada, anonimizada o protegida cuando sea posible; URI sin query string salvo que sea imprescindible para diagnosticar el fallo; referer omitido o reducido al origen; user-agent admisible durante el plazo técnico si sirve para reproducir problemas, después eliminado o agregado. Cada campo responde a una finalidad concreta; no se justifica todo el log con la palabra «seguridad». El criterio aplica también al histórico y al log de Caddy, aunque Nginx esté desactivado.

**Alcance del hold por líneas (dictamen LH1, 8.b).** El hold cubre preferentemente las líneas directamente relacionadas con el caso, un margen temporal razonable antes y después, y los campos necesarios para reconstruir el contexto. No se conserva el log completo del intervalo por comodidad. El intervalo completo solo se autoriza si no es técnicamente posible aislar las líneas relevantes, si el contexto temporal es necesario para verificar la integridad del incidente, si la decisión está documentada y el acceso restringido, y eliminando las líneas no pertinentes cuando deje de ser necesario conservarlas. Texto operativo: «El legal hold se limita a los registros, fechas y categorías necesarios para la incidencia identificada. La conservación del intervalo completo solo se autoriza cuando resulte necesaria para preservar el contexto o no sea técnicamente posible separar los registros relevantes.»

**Deber legal frente a conservación preventiva interna (dictamen LH1, 8.c).** Solo existe un deber legal documentado cuando se identifica una norma aplicable, un requerimiento de autoridad, una orden judicial, una investigación formal o una obligación concreta de conservación. Una instrucción interna no equivale por sí sola a deber legal. Una decisión interna puede ordenar una conservación excepcional basada en interés legítimo o defensa de reclamaciones, pero debe denominarse «conservación preventiva interna» y documentar: quién la autoriza, finalidad, registros afectados, fecha de inicio, plazo o condición de cierre y revisión periódica. No se usa una instrucción interna para convertir indefinidamente un log ordinario en excepción legal.

**Hold de logs: orden obligatorio.**

1. **Copiar y aislar antes de rotar.** Cuando un hold cubre un registro, el registro se copia y se aísla en el almacén de retención **antes** de que la rotación o la eliminación del activo puedan tocarlo. Si la copia o el aislamiento fallan, la rotación de ese activo se detiene y se notifica un código seguro; no se rota ni se borra nada afectado.
2. **Cifrado y hash** de la copia según R2 y R3 (sección 6).
3. **Acceso restringido** según R4 (sección 7).
4. **Purgas ordinarias** siguen aplicándose a lo **no afectado** por el hold.

**Campos obligatorios del hold de logs** (además de los de `ds_legal_holds`):

- servicio de origen (p. ej. contenedor o componente);
- tipo de base: `deber_legal_documentado` o `conservacion_preventiva_interna` (dictamen LH1, 8.c);
- líneas o registros identificados y margen temporal (dictamen LH1, 8.b);
- intervalo temporal, solo si se cumplen las condiciones de 8.b (inicio y fin, UTC);
- categorías de registro incluidas (activos, rotados o de sistema);
- motivo;
- persona autorizante;
- fecha de inicio, condición de cierre y revisión periódica;
- fecha y motivo de cierre.

El cierre sigue la regla de R6: se elimina la copia y se verifica su ausencia. El cierre no borra el activo por sí solo; lo decide la purga ordinaria de 30 días.

**Cerrado** por el dictamen LH1 (8.a, 8.b y 8.c): base jurídica, tratamiento de campos, alcance por líneas y uso de «conservación preventiva interna».

### 4.4 Relación con los holds de Luna (095)

Los holds de `ds_public_audit_evidence_retention` (LV5, `hold_status`) ya existen. Propuesta v1: **no migrarlos**. `ds_legal_hold_blocks_v1` consulta también `hold_status = 'active'` de la fila de 095 cuando `scope_kind = 'public_report'`, para que una purga respete ambos. Alternativa descartada en v1: migrar los holds de 095 al registro nuevo (requiere cambiar el contrato de Luna; pregunta B de la sección 8).

### 4.5 Planificador

`runRetentionScheduler` mantiene sus tres etapas y sus firmas. R1 añade códigos por etapa (`retention_reports_purge_failed`, etc.). LH1 no cambia el planificador salvo, si se decide, una etapa de verificación de copias (sección 6).

### 4.6 Escenarios esperados

| Caso | Resultado esperado |
|---|---|
| Fila TLS observada hace 30 días; hold colocado hoy | La purga de los 90 días no la borra. Al levantar el hold, la copia se elimina; la fila se borra en el primer ciclo posterior a su `expires_at`. |
| Fila TLS observada hace 95 días, sin hold | Se borra en el ciclo actual. |
| Fila TLS observada hace 95 días, hold colocado hoy | **Pendiente (pregunta 11).** Propuesta: rechazar con `legal_hold_source_missing` si la fila ya no existe; si existe y ya venció, el hold la protege. |
| Informe publicado hoy con evidencia; sin hold | Según dictamen 34: la evidencia detallada se elimina a los 90 días y queda resumen + fecha + resultado + hash; el informe, como máximo 12 meses. Ya no se conserva indefinidamente (R1 debe revisarse). |
| Evidencia detallada de 91 días, sin hold | Se elimina el detalle; queda el resumen con hash. |
| Evidencia detallada de 91 días, con hold `active` | No se elimina ningún detalle mientras dure el hold. |
| Registro de log de 31 días, sin hold | Se elimina en la purga ordinaria. |
| Registro de log de 31 días, con hold activo que lo cubre | Se copia y se aísla antes de rotar. Tras verificar la copia, la rotación del activo puede seguir. La copia, no el activo, se conserva hasta el cierre del hold. |
| Informe de 100 días con hold `active` y runs asociados | No se borra informe, runs, checks ni métricas (cuando se cierre el hueco 2). |
| Hold levantado con `legal_review_date` | Copia eliminada y verificada; fuente sujeta a su purga ordinaria. |

## 5. Roles de base de datos

| Rol | Privilegios propuestos | Motivo |
|---|---|---|
| `ds_migrator` | Propietario de las tablas y funciones nuevas. No se usa en ejecución. | Igual que en 100. |
| `ds_worker` | **Ninguno** sobre `ds_legal_holds*`. Sin cambios en su `INSERT` sobre TLS-E. | El proceso de análisis no coloca ni lee holds. |
| `ds_retention` | `EXECUTE` sobre las purgas (100, 103 y las nuevas). **Sin** acceso directo a las tablas de hold. | Las purgas son `SECURITY DEFINER` y consultan el hold internamente. |
| `ds_legal_hold_admin` (**nuevo**, `NOLOGIN`) | `EXECUTE` sobre colocar, levantar, revisar y leer copia. Sin `SELECT` directo sobre tablas. | Limita quién actúa sobre holds. Decisión pendiente (sección 8, decisión C). |
| `ds_api`, `ds_read` | **Ninguno**, ni tablas ni funciones. | Nada de holds es público (AC-10). |
| Rol de operador | Pertenece a `ds_legal_hold_admin` por aprovisionamiento; sin login compartido. | Trazabilidad del actor. |

Regla general: `REVOKE ALL ... FROM PUBLIC` en tablas y funciones; la tabla de eventos bloquea `UPDATE` y `DELETE` por trigger.

## 6. Copia cifrada, hash y lectura

1. **Creación (al colocar el hold).** Un proceso de confianza, nunca el sandbox ni el broker de egreso, selecciona los elementos del `case_ref` (R5), los serializa en forma canónica, calcula `sha256_plain`, cifra con la DEK, calcula `sha256_cipher`, escribe, **vuelve a leer, descifra y compara**. Si cualquier paso falla, el hold **no se activa** (fallo cerrado, sin copia parcial) y se registra `integrity_failed` o el error categórico correspondiente.
2. **Verificación periódica (propuesta).** Una verificación de hashes por ciclo o por revisión. Pendiente de decisión (sección 8, decisión E).
3. **Lectura.** Solo mediante función de `ds_legal_hold_admin`, con motivo obligatorio. Verifica `sha256_cipher` y `sha256_plain` antes de devolver nada. Un mismatch devuelve `legal_hold_copy_integrity_failed` y registra `integrity_failed`; no devuelve datos parciales.
4. **Levantamiento.** Registra `lifted` con motivo y `legal_review_date`; después destruye la DEK de la copia, borra el texto cifrado, verifica su ausencia y registra `copy_deleted` con `sha256_plain` y `sha256_cipher` como constancia. (Los hashes de contenido eliminado: pregunta 5.)
5. **Clave.** La KEK no aparece en el repositorio, en la base ni en imágenes. Rotación y custodia de la clave: pendiente (sección 8, decisión A).

## 7. Registro de accesos y motivo (R4)

Cada evento contiene: `hold_id`, `event_type`, `actor` (identificador de la persona autorizada, nunca credenciales), `reason` (obligatorio en `read` y `lifted`, 1–500 caracteres), `result` (catálogo cerrado: `ok`, `denied`, `integrity_failed`, `error_categorized`), `occurred_at` (UTC).

El motivo y el actor **no** pueden contener datos personales de la copia ni el contenido leído. Validación de formato y longitud en la función; contenido libre no revisado (riesgo aceptado y pendiente de dictamen, pregunta 12).

## 8. Decisiones pendientes del desarrollador (no decididas)

| Id | Decisión | Opciones |
|---|---|---|
| A | Ubicación y clave de la copia | (a) columna cifrada en la base; (b) volumen cifrado de custodia (aplazado en `public-audit-evidence-custody-v1.md`). Recomendación: (a) para v1, siempre con DEK/KEK fuera de la base, y con revisión del respaldo de la base. |
| B | Convivencia con los holds de Luna (095) | Mantener (sección 4.4) o migrar al registro nuevo. |
| C | Rol nuevo `ds_legal_hold_admin` | Crear rol nuevo (recomendado) o reutilizar `ds_retention` (no recomendado: mezcla purga y decisión de hold). |
| D | Quién puede colocar y levantar | Dictamen 14 §7.a: responsable o delegada; el técnico ejecuta. Confirmar con el abogado (pregunta 10). |
| E | Verificación periódica de hashes | Por ciclo del planificador o solo a demanda. |
| F | Cierre del hueco 2 (runs de informes retenidos) | Bloquear runs en la migración de LH1 o aceptar pérdida de checks con decisión escrita. |
| G | Orden respecto de R1 (103) | Integrar R1 primero (recomendado) o incluir sus cambios en LH1 (no recomendado: duplica revisión). |
| H | Revisión de R1 (103) según dictamen 34 | R1 conserva indefinidamente los informes con evidencia publicada, lo que el dictamen 34 sustituye por 90 días de detalle y 12 meses de informe. Hay que revisar R1 antes de integrarla. Propuesta: revisarla en una tarea propia, fuera de esta spec (norma 17). |

## 9. Preguntas abiertas para el abogado

Una respuesta por pregunta. No se asume ninguna.

1. **Supuestos de activación.** ¿Qué hechos justifican colocar un hold: reclamación, procedimiento administrativo o judicial pendiente, necesidad probatoria justificada u otros? (dictamen 13 §3.a; Luna §8.1).
2. **TLS-E.** ¿La conservación por reclamación de TLS-E sigue el mismo régimen que Luna (revisión semestral, levantamiento con motivo y fecha de revisión jurídica)? El dictamen 32 no está en el repositorio (ver «Estado»).
3. **Duración.** ¿El hold tiene plazo máximo o solo revisiones? ¿Cuál es la periodicidad de revisión?
4. **Contenido de la copia de TLS-E.** El dictamen 32 restringe CN y SAN a `not_covered`. ¿Un hold puede incluir CN y SAN cuando el caso lo exige, o solo el registro conservado a 90 días?
5. **Hashes tras el levantamiento.** ¿Pueden conservarse los `sha256` del contenido eliminado como constancia? El dictamen 13 indica que un hash no es información anónima.
6. **Informes con evidencia publicada.** **Cerrada por el dictamen LH1 (6.b y 6.c):** informe, máximo 12 meses; al cumplirse, retirada de publicación y archivo interno mínimo; evidencia detallada, 90 días; sin 12 ni 36 meses automáticos por clase; clasificación histórica candidato/acreditado, cinco años como registro de auditoría. **6.a cerrada por el dictamen 35 (punto 1):** los 12 meses se cuentan desde la publicación o hasta la sustitución del informe por una versión posterior, lo que ocurra antes. El hash es solo referencia de integridad.
7. **Runs de un informe retenido.** ¿Las comprobaciones (`ds_check_results`) y métricas (`ds_scan_metrics`) del run forman parte de la evidencia que hay que conservar?
8. **Logs.** **Cerrada por el dictamen LH1 (8.a, 8.b y 8.c):** base de interés legítimo (art. 6.1.f RGPD) con tratamiento mínimo de campos; hold por líneas con margen temporal, y el intervalo completo solo en los casos del 8.b; deber legal documentado en sentido estricto, y para lo demás «conservación preventiva interna» con autorización, finalidad, registros, inicio, cierre y revisión. El plazo de 30 días (dictamen 34) se mantiene.

**IP y Caddy (dictamen 35, puntos 2 y 5).** Los registros técnicos o de error pueden incluir temporalmente la IP cuando sea necesaria para diagnosticar fallos, proteger la infraestructura o investigar abusos, con acceso restringido y durante el plazo de la política. Caddy registra la IP y se mantiene esa excepción. La política no publica «30 días» mientras Caddy conserve la IP completa sin rotación ni purga efectiva: primero se aplican rotación, anonimización o desactivación en el host, y después se publica el texto. Si hace falta un texto provisional: «El proxy y otros componentes técnicos pueden conservar temporalmente datos de conexión, incluida la dirección IP, conforme a su configuración de retención vigente. Esta configuración está pendiente de revisión para asegurar el plazo máximo previsto por la política.» El texto de la política (E2/U1) no se despliega antes de corregir el host.
9. **Levantamiento y eliminación.** ¿Basta con eliminar la copia al levantar? ¿Hay que registrar o notificar algo fuera del sistema? ¿La fuente se purga en el siguiente ciclo si ya venció?
10. **Autorización.** ¿Quién puede colocar y levantar: responsable, delegada o ambos? ¿Hace falta revisión jurídica antes de levantar cuando hay procedimiento pendiente (dictamen 14 §7)?
11. **Hold tardío.** Si la fuente ya fue purgada, ¿se rechaza el hold, o se acepta solo lo que exista?
12. **Privacidad de la copia.** ¿Es necesaria una evaluación específica antes de crear copias cifradas de TLS-E y logs (el responsable no ha designado DPD)? ¿Qué texto de la política debe describir la conservación por hold?

## 10. Criterios de aceptación (para la implementación futura)

- **AC-1** Colocar un hold crea copia cifrada solo de los elementos del `case_ref`; un elemento ajeno se rechaza. (R1, R5)
- **AC-2** `sha256_plain` y `sha256_cipher` coinciden con los del texto recalculado; un byte alterado produce `legal_hold_copy_integrity_failed` y no devuelve datos. (R3)
- **AC-3** Si cualquier paso de la copia falla, el hold no queda `active` y no hay copia parcial. (R1, sección 6.1)
- **AC-4** Con hold `active`, la purga TLS (100) no borra la fila aunque `expires_at <= p_now`; sin hold, la borra igual que hoy. (sección 4.1)
- **AC-5** Con hold `active` en un informe, la purga no borra el informe, sus runs, checks ni métricas. (sección 4.2, hueco 2)
- **AC-6** Cada lectura, revisión y levantamiento genera un evento con actor, motivo no vacío y resultado; los eventos no se pueden modificar ni borrar. (R4)
- **AC-7** Al levantar, la copia se elimina y su ausencia se verifica; la fuente no se borra en el mismo paso. (R6)
- **AC-8** Permisos: `ds_worker`, `ds_retention`, `ds_api`, `ds_read` y `ds_migrator` no leen ni modifican tablas de hold; solo `ds_legal_hold_admin` ejecuta sus funciones. (sección 5)
- **AC-9** Un fallo de la copia o de la purga notifica un código seguro por etapa y no expone datos. (R1 decisión 5; sección 4.5)
- **AC-10** Ningún endpoint de API, informe ni interfaz lee las tablas de hold. (prueba de contrato)
- **AC-11** La migración de LH1 se aplica dos veces sin error y con una sola fila en el registro de migraciones.
- **AC-12** Los motivos y actores rechazan valores vacíos, de más de 500 caracteres o con datos personales evidentes de la copia.
- **AC-13** (dictamen 34) Con hold de logs activo, la copia y el aislamiento del intervalo y categorías se verifican **antes** de rotar el activo; si fallan, la rotación no se ejecuta y se emite un código seguro. Una prueba demuestra que el orden es copia → verificación → rotación.
- **AC-14** (dictamen 34) Los registros activos, rotados y de sistema sin hold se eliminan a los 30 días; con hold, solo lo no cubierto por el hold se elimina.
- **AC-15** (dictamen 34) La evidencia detallada de un informe se elimina a los 90 días salvo hold activo; después queda solo resumen, fecha, resultado y hash. El informe no supera 12 meses; el inicio del cómputo es la publicación, o la sustitución por versión posterior si ocurre antes (dictamen 35, punto 1).
- **AC-16** (dictamen LH1, 6.b) Al cumplirse los 12 meses el informe deja de publicarse; el resumen público se elimina o se sustituye por la referencia mínima; el archivo interno (identificador, fecha, resultado, versión de reglas y hash) queda fuera de la API pública. Con reclamación, investigación o hold, la parte afectada pasa a un expediente separado.
- **AC-17** (dictamen LH1, 8.a) Los registros de acceso se guardan con IP truncada, anonimizada o protegida, URI sin query salvo diagnóstico justificado, referer reducido al origen y user-agent eliminado o agregado al final de su plazo técnico. Aplica también al log de Caddy.
- **AC-18** (dictamen LH1, 8.b) Un hold de logs guarda solo las líneas relacionadas con el caso, su margen temporal y los campos necesarios. El intervalo completo solo se guarda con las condiciones del 8.b documentadas; las líneas no pertinentes se eliminan cuando dejan de ser necesarias.
- **AC-19** (dictamen LH1, 8.c) Cada hold declara su tipo (`deber_legal_documentado` o `conservacion_preventiva_interna`). Una instrucción interna nunca se registra como deber legal, y ningún log ordinario pasa a excepción sin hold documentado.

## 11. Tests previstos (no escritos; cada uno empieza en rojo)

| Fichero previsto | Qué demuestra |
|---|---|
| `legal-hold-placement.postgres.spec.ts` | AC-1, AC-3: copia por elementos del caso; hold fallido no queda activo. |
| `legal-hold-copy-integrity.spec.ts` | AC-2: hashes; alteración de un byte; lectura fallida sin datos. |
| `legal-hold-tls-purge.postgres.spec.ts` | AC-4: 89 días conservados, 91 días sin hold eliminados, 91 días con hold conservados. |
| `legal-hold-report-purge.postgres.spec.ts` | AC-5: informe de 100 días con hold; runs, checks y métricas intactos; sin hold, eliminados como hoy. |
| `legal-hold-access-log.postgres.spec.ts` | AC-6, AC-12: eventos obligatorios; inmutabilidad; motivo obligatorio. |
| `legal-hold-lift-deletion.postgres.spec.ts` | AC-7: copia destruida y verificada; fuente intacta en el paso de levantamiento. |
| `legal-hold-roles.postgres.spec.ts` | AC-8: privilegios negativos por rol. |
| `legal-hold-api-contract.spec.ts` | AC-10: ningún endpoint, informe ni vista lee las tablas. |
| `retention-scheduler.legal-hold.spec.ts` | AC-9: código por etapa y ejecución de las demás etapas. |
| `legal-hold-end-to-end.postgres.spec.ts` | Recorrido completo (norma 21): colocar → purga conserva → lectura con motivo → levantar → copia eliminada → siguiente purga borra la fuente vencida. |
| `legal-hold-migration.postgres.spec.ts` | AC-11: migración idempotente. |
| `legal-hold-log-rotation.spec.ts` | AC-13: orden copia → verificación → rotación; fallo de copia detiene la rotación. |
| `legal-hold-log-retention.spec.ts` | AC-14: registro de 29, 30 y 31 días; con y sin hold; solo lo no cubierto se elimina. |
| `legal-hold-report-phases.postgres.spec.ts` | AC-15: detalle a 89 y 91 días; resumen con hash tras 90; hold suspende la fase. |

Gates por implementación: tests del módulo y del recorrido, `pnpm ci:verify postgres` (atajo «Integración PostgreSQL» de `AGENTS.md`), `tsc --noEmit` y eslint del paquete. Sin cambios de UI, no aplica Lighthouse.

## 12. Plan por tareas pequeñas

Cada tarea es una unidad de commit revisable (norma 17). Ninguna empieza hasta que el desarrollador indique cuál abordar (salvo autorización expresa de la secuencia, norma 33).

| Tarea | Contenido | Bloqueada por |
|---|---|---|
| **LH1-0** | Esta spec (sin código). | — |
| **LH1-1** | Dictamen del abogado sobre las preguntas 1 a 12. | Abogado |
| **LH1-2** | Decisiones A a G del desarrollador. | LH1-1 |
| **LH1-3** | Migración del registro de hold, eventos y roles (tests en rojo primero). | LH1-2 |
| **LH1-4** | Módulo puro de copia cifrada y hash, sin BD (`legal-hold-copy-*`). | LH1-2 |
| **LH1-5** | Colocar, leer y levantar, con eventos (funciones SQL y su adaptador TS). | LH1-3, LH1-4 |
| **LH1-6** | Purga TLS con hold (nueva migración sobre la función de 100). | LH1-5 |
| **LH1-7** | Purga de informes por fases (detalle 90 días, resumen con hash, archivo interno a los 12 meses) con hold y cierre del hueco 2. | R1 (103) revisada según dictamen 34 (decisión H), LH1-5 y pregunta 6.a respondida |
| **LH1-8** | Recorrido integrado y verificación de planificador. | LH1-6, LH1-7 |
| **LH1-9** | Logs: copia previa a rotación, purga de 30 días, tratamiento de campos (8.a) y hold por líneas (8.b). | Decisión sobre la configuración `json-file` en producción; sin bloqueo jurídico |
| **LH1-10** | Documentación humana en `doc/` y limpieza de `wanna-bes.md` tras implementar (norma 5 y 7). | LH1-8 |

## 13. Riesgos y límites de esta spec

- Un hold **no restaura** datos ya purgados (pregunta 11).
- Los hashes identifican contenido; no lo anonimizan (dictamen 13 §3.c).
- La copia cifrada es un tratamiento nuevo y su base jurídica no está decidida.
- Las comprobaciones de este documento son lectura de código y specs; no se ejecutó ninguna prueba de la implementación.
