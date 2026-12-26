# Procedimiento de revisión y rectificación de hallazgos públicos

## Propósito y alcance

DesarrolloSeguro.org publica informes de análisis públicos sobre webs (`/app/`, análisis V1 y V2). El dictamen jurídico del 2026-12-18 exige un procedimiento para revisar y rectificar hallazgos públicos erróneos.

Este procedimiento:

- corrige errores demostrados en un informe publicado: mediciones irreproducibles, falsos positivos del catálogo o de una regla, cambios posteriores del sitio o errores de redacción;
- es **interno**, con un **aviso público** en la web y sin formularios ni servicios nuevos. La única persistencia propia es la marca de rectificación (ver «Marca de rectificación en el informe»);
- no suaviza los hallazgos acreditados. Un hallazgo que se reproduce con la evidencia conservada se mantiene, con su calificación legal, aunque la persona afectada no esté de acuerdo.

El procedimiento aplica a los informes publicados de análisis públicos. No cubre el análisis privado de auditoría interna ni las solicitudes de acceso, supresión u oposición regidas por la política de privacidad, que siguen la vía de `contacto@desarrolloseguro.org` descrita en la política.

## Canal de contacto

- Único canal: `contacto@desarrolloseguro.org`, ya publicado en la [política de privacidad](../../desarrollo-seguro/politica-de-privacidad.html) (secciones 01 y 06).
- No existe formulario ni buzón automatizado. No se crea un canal nuevo para este procedimiento.

## Quién puede pedir una rectificación

- **Titular del dominio auditado**, o persona con capacidad de representación del titular. Basta una declaración de titularidad o representación en el propio mensaje; no se piden documentos de identidad.
- **Otra persona afectada** por el contenido del informe, por ejemplo un proveedor o tercero identificado en él. Debe indicar en qué medida le afecta el hallazgo.
- Cualquier otra persona puede señalar un error de redacción evidente. Se trata igual que una solicitud de revisión, sin exigir legitimación.

## Causas admisibles de rectificación

| Causa | Qué significa | Resultado si se acredita |
| --- | --- | --- |
| Error de medición reproducible | Al repetir la medición con la evidencia conservada o con una nueva captura del mismo perfil, el hecho observado no ocurre tal como el informe lo describe. | Corregir o retirar el hallazgo afectado. |
| Falso positivo del catálogo o de una regla | Un proveedor, cookie o finalidad está mal identificado, o una regla legal se aplica a un caso que no entra en su supuesto. | Corregir la clasificación o retirar el hallazgo; registrar la versión del catálogo o regla. |
| Cambio posterior demostrable en el sitio | El sitio ha cambiado después de la captura y la persona aporta prueba fechada (captura, archivo o registro) de que el hecho ya no existe. | Publicar un informe nuevo que recoja el cambio con su fecha; el informe anterior no se modifica y caduca según la retención. |
| Error de redacción | El texto del informe no corresponde a la evidencia que lo sustenta. | Corregir el texto; la clasificación no cambia si la evidencia se mantiene. |

## Causas que NO son motivo de rectificación

- El desacuerdo con la calificación legal de una conducta acreditada, o con la norma aplicable, cuando la evidencia se reproduce.
- La petición de retirar un hallazgo reproducible porque resulta perjudicial o porque el sitio lo considera injusto.
- La ausencia de denuncia, de resolución administrativa o de sanción previa.
- La mera adopción posterior de una política o banner nuevo, si la evidencia del informe original se reproduce. Ese cambio se documenta como hecho nuevo, sin borrar la medición anterior.
- La falta de datos de un control no evaluado. Un control no evaluado se marca como tal y no contamina los demás hallazgos.

Estas reglas proceden de [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md): un incumplimiento legal acreditado se comunica y se mantiene mientras la prueba lo sostenga.

## Pasos

1. **Recepción.** Se confirma la recepción por correo en un plazo objetivo de 5 días hábiles. El mensaje debe indicar la URL del informe (o su identificador), el hallazgo afectado, la causa invocada y el motivo. Puede adjuntarse la evidencia del solicitante.
2. **Admisibilidad.** Se comprueba que el informe existe, que el hallazgo está identificado y que la causa invocada es una de las admitidas. Si no lo es, se responde indicando la causa no admitida y los motivos.
3. **Reproducción.** Se repite la verificación con los datos conservados del informe: el run y los hechos de captura almacenados en la misma fila, la versión del catálogo y la versión de la regla del hallazgo. Si los datos conservados no bastan, se repite la captura con el mismo perfil y en el mismo laboratorio. Ambos resultados se registran.
4. **Decisión.** Cada hallazgo queda en una de estas situaciones:
   - **Mantener**: la evidencia se reproduce y la causa no se acredita. Se responde con la razón.
   - **Reconocer el error**: el hecho no se reproduce con evidencia suficiente, o la clasificación, el texto o la atribución son erróneos según lo demostrado.
   Si los datos conservados ya no existen y la nueva captura tampoco reproduce el hecho, se reconoce el error. Si la nueva captura lo reproduce, se mantiene.
5. **Aplicación.** Si el error queda demostrado, se publica un informe nuevo corregido, generado con un nuevo análisis del mismo sitio. El informe anterior no se modifica ni se borra: se le coloca la marca de rectificación (ver «Marca de rectificación en el informe») y caduca según la retención. Se comunica la publicación al solicitante.
6. **Constancia.** Se registra en un documento interno fuera del repositorio y de la base de datos: número de caso, fecha de recepción, identificador del informe, hallazgo, causa, resultado de la reproducción, versión del catálogo y de la regla, decisión, fecha de decisión y fecha de respuesta.
7. **Respuesta.** Se responde por correo con la decisión, la razón y, si corresponde, el hallazgo corregido. La respuesta indica que el hallazgo acreditado se mantiene cuando la evidencia lo sostiene, y que la persona puede acudir a la Agencia Española de Protección de Datos u otro organismo competente.

## Plazo objetivo

- **Objetivo: 10 días hábiles** desde la recepción hasta la respuesta motivada. Es un objetivo de servicio, no un plazo legal. Si el caso requiere una nueva captura o revisión jurídica, se informa al solicitante del motivo del retraso y de la fecha prevista.
- Pendiente de confirmación por el desarrollador.

## Privacidad de los datos del solicitante

- Datos mínimos: nombre o denominación, correo de respuesta, URL o identificador del informe, hallazgo, causa, descripción y evidencia aportada.
- No se piden documentos de identidad, contraseñas ni datos de terceros que no sean necesarios.
- Las capturas o evidencias aportadas con datos personales de terceros se usan solo para la revisión. No se publican ni se reutilizan.
- No se añaden rastreadores, formularios de terceros ni servicios de análisis al procedimiento.
- Correspondencia y registro de constancia: se conservan solo mientras sean necesarios para la respuesta y para acreditar la decisión. Plazo propuesto de conservación: 12 meses desde el cierre. Pendiente de confirmación por el desarrollador.

## Marca de rectificación en el informe

Decisión del desarrollador (2026-12-24): **solo anotar**. Un informe publicado con un error reconocido recibe una marca visible; el informe original no se borra, no se retira y no se modifica. `public.ds_public_audit_reports` sigue siendo inmutable.

El aspecto público lo fija el **dictamen 33**; la conservación y el contenido del historial, el [**dictamen 34**, C2](legal-dictamen-34.md) y el [**dictamen 35**, punto 4](legal-dictamen-35.md), que prevalece: cinco años desde cada rectificación y copia completa de cada texto público, no solo huellas. Decidido por el abogado, sustituye a las decisiones previas: textos provisionales; historial borrado con el informe a los 90 días; «versión revisada» como versión de reglas más huella; y «cambio posterior del sitio» sin publicar.

### Textos (dictamen 33, literales)

- Rótulo, cuando el contenido original no cambia: «Informe marcado como rectificado».
- Con elemento determinado: «Tras una revisión realizada el [fecha] a las [hora] UTC, este informe ha sido marcado como rectificado. El informe original se conserva tal como se publicó, sin cambios. La rectificación afecta a [hallazgo, clasificación, nota o elemento concreto]. El resultado original puede contener un error en ese aspecto.»
- Sin elemento determinado, las dos últimas frases se sustituyen por: «La revisión afecta a uno o más elementos del análisis que requieren comprobación adicional. El resultado original puede contener un error.»

El [elemento] sale de una lista cerrada, sin texto libre ni datos personales:

| `element_kind` | Se muestra | Validación |
|---|---|---|
| `finding` | al hallazgo “título publicado” | El código está entre los hallazgos del informe. Hecho o presencia (dictamen 37, punto 7). |
| `finding_classification` | a la clasificación del hallazgo “título publicado” | Igual. Categoría, gravedad o estado (dictamen 37, punto 7). |
| `score` | a la nota | El informe muestra una nota y no lleva código. Cálculo (dictamen 37, punto 7). |
| sin valor | frases de elemento no determinado | No lleva código. |

Otro «elemento concreto» (una medición suelta, por ejemplo) no está en la lista: se anota sin determinar.

### Cambio posterior del sitio (dictamen 34, C2)

Queda **excluido de la rectificación**: se publica solo el literal «El sitio fue observado posteriormente con un comportamiento diferente.», en un aviso aparte, sin el rótulo de rectificación ni las frases sobre un posible error. No se presenta como error del informe original si era correcto en la fecha de su observación: quien anota comprueba esa condición. Se guarda en el mismo historial con el motivo `site_change`; no publica elemento.

### Alcance y límites

- Solo informes V2 (`public-audit-published-report-v2`). V1 y la auditoría privada quedan fuera.
- No hay ruta pública, API ni interfaz de escritura. No hay forma de quitar ni corregir una anotación; solo de añadir otra.
- El público ve la fecha y hora de la revisión y el elemento, o el aviso de cambio posterior. El resto del historial es interno. La identidad del solicitante y la correspondencia siguen fuera del sistema (paso 6).
- No cambian el contrato del informe, la nota, los hallazgos ni el listado del historial del dominio.

### Persistencia (migración 109)

Tabla `public.ds_public_audit_report_rectifications`, de solo adición. Una fila por rectificación:

| Exigido (dictamen 35, punto 4) | Columnas |
|---|---|
| Versión completa de cada texto público | `previous_version_text`, `posterior_version_text`, `new_report_public_text` |
| Nota y resultados publicados | `report_public_json`, `new_report_public_json` (copia completa del informe publicado) |
| Hash del informe | `report_sha256`, `new_report_sha256` |
| Hash de la versión anterior y posterior | `previous_version_sha256`, `posterior_version_sha256`, `new_report_text_sha256` |
| Fecha y hora UTC | `annotated_at` (la rectificación), `reviewed_at` (la revisión) |
| Fecha de publicación del original | `report_published_at` (no cambia) y `new_report_published_at` |
| Motivo | `reason`: `measurement_error`, `catalog_false_positive`, `wording_error`, `site_change` |
| Elemento rectificado | `element_kind`, `finding_code` |
| Versión de reglas | `report_rules_version`, `new_report_rules_version` |
| Quién autorizó | `approver`, identificador interno (`^[a-z0-9][a-z0-9_-]{1,63}$`); `annotated_by` guarda además el rol de sesión |
| Relación entre versiones | `report_id`, `new_report_id`, `sequence`, `previous_rectification_id` |

- Huellas SHA-256 en UTF-8; la del informe, sobre `report_json::text` tal como está guardado.
- **Sin claves foráneas al informe**: las purgas de informes (incluida la de `nodo/R1`) no borran ni quedan bloqueadas por el historial. La copia sobrevive a la eliminación del informe a los 90 días.
- **Cinco años desde cada rectificación** (`annotated_at`): un trigger impide cambiar filas, vaciar la tabla y borrar una fila antes de su plazo, también al propietario. El informe original conserva su fecha de publicación.
- La versión nueva, si se indica, debe ser otro informe V2 del mismo dominio publicado después.
- `ds_annotate_public_audit_report_rectification_v1(previous_report_id, new_report_id, reviewed_at, reason, element_kind, finding_code, approver, previous_version_text, posterior_version_text, new_report_public_text)`: única vía de escritura, `SECURITY DEFINER`. Exige los diez argumentos (admiten `NULL` la versión nueva y su texto, el tipo de elemento y el código). Repetir la misma rectificación no la duplica; repetirla con otros textos es un error.
- `ds_read_public_audit_report_rectifications_v1(report_id)`: fecha, elemento y `site_change`; respeta `opted_out_at`. Purgado el informe, las marcas se siguen leyendo mientras exista su resumen (migración 110), para que la vista de resumen no muestre una nota rectificada sin su marca; suprimidos ambos, no se publica nada.

### Versiones de cada texto público

El texto visible no está en la base: lo componen los componentes web a partir del informe. Antes de anotar se genera con `apps/desarrollo-seguro/web/scripts/render-public-report-version.mjs <informe.json> <marcas.json> <salida.html>`, que usa esos mismos componentes:

1. Versión anterior: el informe y las marcas que ya tuviera (`[]` si ninguna).
2. Versión posterior: las mismas marcas más la nueva.
3. Si hay informe nuevo: su texto, con `[]`.

La base guarda lo que recibe y calcula sus huellas; **no puede comprobar que el texto corresponda al informe**. Debe generarse con la versión del código desplegada: un cambio posterior de los textos web no altera las copias ya guardadas. No se archivan la cabecera y el pie del sitio ni las hojas de estilo.

### Evidencia personal y evidencia técnica interna

Se archiva la copia **pública** completa. No se copian `run_json`, `capture_facts_json` ni evidencias internas. **Sin decidir:** si el informe publicado contiene evidencia personal innecesaria y qué evidencia técnica interna minimizada, separada y protegida habría que conservar además (el dictamen 35, punto 1, manda eliminar la detallada a los 90 días).

### Sin decidir

- La evidencia técnica interna minimizada (apartado anterior).
- Qué ocurre al cumplirse los cinco años: no hay purga del historial.
- Si la versión nueva es obligatoria en algún motivo.
- Formato de identificación de quien autoriza.
- Si el historial debe poder consultarse en público después de purgado el informe.
- Plazo de la constancia externa del caso, propuesto en 12 meses, frente a los cinco años del historial.

### Roles

- **Anotar:** ningún rol de ejecución (`ds_api`, `ds_worker`, `ds_read`, `ds_retention`, `PUBLIC`) recibe `EXECUTE` ni privilegios sobre la tabla. La ejecuta una persona operadora con la credencial propietaria del esquema (`ds_migrator`) o administradora de la base.
- **Leer:** solo `ds_api` recibe `EXECUTE` sobre la función de lectura, en ambos aprovisionadores.

### Lectura pública y aviso

- Bandera `DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED`, **apagada por defecto**; solo admite `true` o `false`.
- Apagada: la API no consulta las marcas y la respuesta del informe es idéntica a la anterior.
- Encendida: `GET public-audit-v2/reports/:reportId` añade `rectifications: [{ reviewedAt, element }]` solo en los informes marcados. Si las marcas no se pueden leer, la petición responde 503: nunca se sirve el informe callando una marca que puede existir.
- `GET public-audit-v2/reports/:reportId/summary` (informe de más de 90 días) añade el mismo campo con la misma bandera y el mismo 503; la vista de resumen muestra el mismo aviso antes del resultado. El resumen no tiene hallazgos, así que ahí no se exige que el hallazgo señalado esté en él.
- El navegador valida ese campo por separado (un hallazgo señalado debe estar en el informe), valida el informe con el contrato público sin él y muestra un aviso antes del veredicto: el rótulo una vez y un párrafo por marca.

### Criterios de aceptación

- Integración PostgreSQL: anotar no cambia la fila del informe; el historial conserva la copia completa de cada versión con sus hashes, fechas, motivo, elemento, reglas, autorización y relación; repetir no duplica; rechaza valores no válidos; no se puede cambiar, vaciar ni borrar antes de cinco años desde cada rectificación; `ds_api`, `ds_worker` y `ds_read` no pueden anotar ni tocar la tabla; `ds_api` puede leer; borrar el informe no borra su historial.
- API: con la bandera apagada no se leen; encendida, se añaden solo si existen, y un fallo de lectura es 503.
- Web: literales exactos para cada tipo de elemento; el cambio posterior va en un aviso aparte sin rótulo de rectificación; sin campo no hay aviso; un campo mal formado o un hallazgo ajeno al informe invalidan la respuesta.

## Límites técnicos (pendiente)

Las siguientes capacidades **no existen**:

- **Retirar o reemitir un informe.** Descartado por la decisión de solo anotar.
- **Marca en el historial público.** El aviso solo aparece al abrir el informe.
- **Exclusión de un dominio del historial.** La lectura pública filtra por `domains.opted_out_at IS NULL`, pero la aplicación no establece esa marca. No hay flujo para hacerlo desde una solicitud.
- **Registro de solicitudes en base de datos.** No existe tabla ni función para registrar casos. La constancia es manual y fuera del sistema.
- **Catálogo en el informe público.** El `catalogVersion` se elimina del informe publicado y queda solo en la medición interna del run (`run_json`). La reproducción depende de esos datos internos, que no se muestran al público.
- **Purga por antigüedad.** `ds_purge_expired_reports` elimina informes con más de 90 días desde su finalización (la función rechaza cortes más recientes). Desde la migración 106 (RET1, [`public-audit-report-retention-v1.md`](public-audit-report-retention-v1.md)) el trabajo asociado conserva su fila sin referencia al informe, y los informes con registro de evidencia publicada no se purgan mientras exista ese registro. Tras la purga no hay datos para reproducir el hallazgo original; en ese caso solo cabe la nueva captura del paso 3.

Cuando se acuerde implementar la retirada o la anotación del informe anterior, debe escribirse primero una spec de la capacidad con su migración, sus pruebas de integración y su efecto en el historial público.

## Criterios de aceptación

- El aviso público en la página de metodología indica cómo pedir una corrección, qué se revisa, el plazo objetivo y que los incumplimientos acreditados con evidencia no se retiran por desacuerdo.
- El aviso remite únicamente a `contacto@desarrolloseguro.org` y no introduce formularios ni servicios de terceros.
- La documentación humana en `doc/` describe el procedimiento operativo y los pasos de constancia.
- Las pruebas de páginas estáticas verifican el aviso y el canal de contacto.
- Ninguna parte del procedimiento modifica ni borra un informe publicado; la marca se guarda aparte.
