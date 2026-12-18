# Hallazgos legales de rastreadores tras rechazar (V2, paso 3 de 6)

Estado: especificación previa a la implementación. Regla `tracker_storage_after_reject_v1` (clon adaptado de la regla A).
Base de hechos: [`public-audit-v2-rejected-phase-facts.md`](public-audit-v2-rejected-phase-facts.md) (filas `rejected`/`after_action`, publicadas desde el paso 2b).
Regla A, de la que deriva: [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md).
Hoja de ruta de la observación tras rechazar: [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md).

Fuente transversal: [`legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md).

## Aviso de origen del texto

El texto de esta regla deriva de la regla A. Revisión jurídica de interpretación y redacción concluida el 2026-12-18; la acreditación técnica sigue condicionada por el dictamen. La publicación como hallazgo acreditado se decidió por el desarrollador (2026-12-17) porque es el mismo hecho legal que la regla A: instalación o permanencia de cookies o almacenamiento de seguimiento sin consentimiento, según el artículo 22.2 de la LSSI.

## Alcance

Convierte las filas de medición de navegador de la rama `reject`, en la fase `rejected` (checkpoint `after_action`), en hallazgos legales acreditados. Solo cubre cookies y almacenamiento web reconocidos por el catálogo curado.

No cubre: peticiones de terceros tras rechazar (candidato sin precepto ni multa, [`public-audit-v2-tracker-request-after-reject.md`](public-audit-v2-tracker-request-after-reject.md)), marca de identificadores (paso 5), ramas `accept_withdraw` ni las fases `accepted`/`after_withdrawal`, ni la interpretación del CMP.

## Regla: `tracker_storage_after_reject_v1`

Dos códigos de hallazgo, uno por proveedor y código:

| Código | Significado | Filas citadas |
| --- | --- | --- |
| `tracking_storage_persists_after_reject` | La misma identidad ya estaba en `before_consent` de la rama `reject`: sigue presente tras rechazar. | Las filas `rejected` del proveedor que persisten **y** sus filas `before_consent` equivalentes de la rama `reject`. |
| `tracking_storage_appears_after_reject` | La identidad no estaba en `before_consent` de la rama `reject`: aparece tras rechazar. | Solo las filas `rejected` del proveedor que aparecen. |

### Fila que cualifica

Una fila `cookie` o `web_storage` cualifica cuando cumple todo lo siguiente:

- Fase `rejected`, checkpoint `after_action`, rama `reject`. El rechazo solo se ejecuta en esa rama.
- `recognition` no nula, `origin: "curated"`, `providerId` no nulo y categoría `analytics`, `advertising`, `heatmap` o `social`.
- Su proveedor no está en `PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1` (`google-tag-manager`, `matomo-cloud`). Esa exclusión es la de la regla A.
- Su nombre no figura en `PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1` para su proveedor (finalidad no determinada, dictamen de 2026-12-18). Es el mismo criterio de la regla A, aplicado por la misma función compartida.

Finalidad no determinada: las filas `rejected` de nombres de la lista (Hotjar: `_hjClosedSurveyInvites`, `_hjDonePolls`, `_hjMinimizedPolls`, estado de encuestas) no generan hallazgo, ni de persistencia ni de aparición. Siguen publicadas como hechos medidos. Los identificadores de seguimiento de Hotjar siguen cualificando. Las comprobaciones técnicas de Hotjar (`_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest`, `_hjTLDTest`) no están en la lista y sí cualifican, tanto si persisten como si aparecen tras rechazar. Motivo (dictamen jurídico 2026-12-18 y su ampliación, decisión del desarrollador): no son cookies ni claves exentas; no son necesarias para el servicio que pide el usuario y no se han solicitado ni consentido, aunque no guarden identificador ni duren más de unos milisegundos.

Identidad de una fila (criterio de persistencia):

- Cookie: tipo `cookie`, nombre, hostname.
- Almacenamiento web: tipo `web_storage`, tipo de almacenamiento (`storageKind`), nombre de clave (`keyName`), hostname.

La fila `before_consent` equivalente es la de `before_consent`/`initial` en la rama `reject` con la misma identidad, sea cual sea su reconocimiento.

### Reglas de agrupación

- Por cada proveedor que cualifica, se separan sus filas `rejected` en dos conjuntos: las que tienen identidad presente en `before_consent` de la rama `reject` (persisten) y las que no (aparecen).
- Un proveedor puede producir un hallazgo de cada código, uno o ninguno.
- Un hallazgo por (código, proveedor). Orden: por proveedor (texto ascendente); dentro del proveedor, primero `persists`, después `appears`.
- Las referencias del hallazgo se ordenan como las filas aparecen en la medición, sin duplicados.

### Atributos del hallazgo

Iguales a la regla A, salvo la fase:

- `classification: "legal"`, `phase: "rejected"`, `status: "accredited"`, `severity: "grave"`, `certainty: "confirmed"`.
- `sourceRefs` y `legalBasisRefs`: `es-lssi`.

Severidad `grave` es un criterio interno del informe (la regla A ya lo presenta así). La calificación legal se muestra aparte.

### Base legal

Misma que la regla A: LSSI art. 22.2; tipificación art. 38.4.g (infracción leve); máximo legal de 30.000 € según art. 39.1; AEPD, art. 43.1; vía `ex_officio_or_complaint`; y el mismo descargo visible «si el titular opera en España». La consecuencia publicada reutiliza las provisiones de la regla A con un código de conducta propio:

- `conductCode`: `tracker_storage_after_reject`.

### Textos publicados

Copia por código (texto en español, según el dictamen de 2026-12-18). Ambos hallazgos comparten el mismo bloque jurídico común: «Calificación legal: infracción leve, artículo 38.4.g de la LSSI. Multa máxima legal: 30.000 €, conforme al artículo 39.1.c. Organismo competente: Agencia Española de Protección de Datos, conforme al artículo 43.1. La severidad asignada por Desarrollo Seguro es un criterio interno del informe. La cuantía indicada corresponde al máximo legal previsto para este tipo de infracción, no a una sanción impuesta, y no se acumula automáticamente con otros hallazgos. La aplicación de este bloque requiere que resulte aplicable la legislación española. La mera accesibilidad de una web desde España no resulta suficiente para determinarlo.»

- `tracking_storage_persists_after_reject`: título «Incumplimiento legal acreditado: almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo». Descripción: «Durante la navegación analizada se detectó la instalación de cookies o tecnologías de almacenamiento con una finalidad de seguimiento no exenta antes de obtener el consentimiento. Dicho almacenamiento continuaba presente después de rechazarlo. La instalación sin consentimiento incumple el artículo 22.2 de la LSSI.» más el bloque común.
- `tracking_storage_appears_after_reject`: título «Incumplimiento legal acreditado: instalación de almacenamiento de seguimiento sin consentimiento tras el rechazo». Descripción: «Después de ejecutar el rechazo del consentimiento se acreditó la instalación de cookies o tecnologías de almacenamiento destinadas a una finalidad de seguimiento no exenta. Esta instalación sin consentimiento incumple el artículo 22.2 de la LSSI.» más el bloque común.
- Conducta publicada (`tracker_storage_after_reject`): «Cookies o almacenamiento de seguimiento presentes tras rechazar el consentimiento».

### Validación causal

`validatePublicAuditCausalGroupV1` recalcula el hallazgo desde la medición. Acepta el grupo solo si:

- El hallazgo es legal, acreditado, confirmado, de fase `rejected` y código de una de las dos variantes.
- El conjunto de filas recalculado para ese proveedor y ese código coincide exactamente con `evidenceRefs` del hallazgo y del grupo.
- Severidad, fuentes y base legal coinciden con el cálculo.
- Cada fila publicada tiene el tipo, hostname, fase y reconocimiento de su fila medida. Las filas `before_consent` equivalentes conservan su fase `before_consent`.

## Criterios de aceptación

1. Una cookie curada de analítica medida tras rechazar, sin equivalente en `before_consent` de la rama `reject`, produce `tracking_storage_appears_after_reject` con su base `es-lssi`.
2. La misma cookie también presente en `before_consent` de la rama `reject` produce `tracking_storage_persists_after_reject` y cita las dos filas.
3. Un proveedor con filas que persisten y otras que aparecen produce dos hallazgos, uno por código.
4. No cualifican: fila con fase `before_consent` (la regla A la trata aparte), fila de rama `accept_withdraw` en fase `rejected`, origen `seed`, sin reconocimiento, categoría no necesaria, `google-tag-manager` y `matomo-cloud`, nombres de finalidad no determinada, y peticiones de terceros.
4b. Finalidad no determinada: una cookie `_hjDonePolls` de Hotjar que aparece tras rechazar no produce hallazgo y sigue medida. Una cookie `_hjCookieTest` que aparece tras rechazar sí produce `tracking_storage_appears_after_reject`. La misma cookie de encuestas bajo otro proveedor sí produce hallazgo. La coincidencia no distingue mayúsculas.
5. Sin filas `rejected`, el resultado es vacío y el informe es idéntico al actual (regresión).
6. El validador rechaza severidad alterada, referencias incompletas, código o fase distintos, reconocimiento u hostname publicado distintos, filas medidas ausentes y clasificación no legal.
7. La regla A no cambia: sus salidas y sus fixtures son idénticos.
8. Un hallazgo legal acreditado sin consecuencia legal hace fallar el parseo del informe.
9. El informe con `afterReject` valida con `parsePublicAuditPublishedReportV2` y su resumen es `confirmed_legal_violation`.

## Límites

- Sin dependencias nuevas.
- Sin cambios en la observación, en el procesador ni en las fases `accepted` y `after_withdrawal`.
- Revisión jurídica de interpretación y redacción concluida el 2026-12-18 (dictamen). La acreditación técnica sigue condicionada por el dictamen: no se cambian aquí reglas de acreditación ni de catálogo.
