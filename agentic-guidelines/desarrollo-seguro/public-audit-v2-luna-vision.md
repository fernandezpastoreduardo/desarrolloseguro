# Reconocimiento visual de Luna para acreditar la ausencia de aviso (V2)

Estado: especificación acordada en sus decisiones de 2026-12-21 (sección 13). LV0 cerrada. LV1 implementada (contrato en core, sin transporte, captura, combinador ni cableado). LV2 implementada (captura en worker, apagada por defecto, sin proveedor). LV3 implementada (transporte al proveedor en worker, sin cableado, con tope de cuerpo de 2,5 MiB; ver sección 11). Quedan preguntas abiertas (sección 12.2) que bloquean solo las tareas que indican. Fecha: 2026-12-21.

Fuentes:

- Entrevista de requisitos del reconocimiento visual, respuestas Q1-Q8 (2026-12-21). Sus decisiones se recogen aquí; las Q1-Q8 no se repiten literalmente.
- Preguntas de la sección 12, respondidas por el desarrollador el 2026-12-21 (decisiones P1-P18 registradas en la sección 13).
- Dictamen #10 (2026-12-21) sobre ausencia de aviso e instalación de cookies no exentas: §3 tabla de topes, §4 textos, §5 condiciones y estados. Registrado en [`legal-dictamen-no-notice-cookies.md`](legal-dictamen-no-notice-cookies.md).
- Especificación de la regla de ausencia de aviso: [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md). Sus puntos R3-R6 y §5 que estaban pendientes quedan resueltos por el dictamen #10 (decidido por el abogado, sustituye a la decisión previa; ver sección 13).
- Transporte V1 que se reutiliza: [`public-audit-luna-responses-transport-v1.md`](public-audit-luna-responses-transport-v1.md) y [`public-audit-luna-consent-ui-vision-transport-v1.md`](public-audit-luna-consent-ui-vision-transport-v1.md). Esta spec no modifica V1 ni la auditoría privada.

Principios transversales: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md) y la regla A de [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md).

## 1. Objetivo y límites

**Objetivo.** Dar a la regla de ausencia de aviso una prueba visual que el detector determinista no puede dar por sí solo: si en las capturas de la página analizada se ve algún mecanismo de consentimiento o de control de cookies. Luna clasifica capturas; no decide nada más.

**Principio.** La ausencia de detección no equivale a acreditar inexistencia. Luna no puede ser la única fuente de una ausencia, y nunca convierte un indeterminado en negativo.

**Luna no puede:**

- determinar una infracción legal, su precepto, su cuantía ni su organismo;
- calcular ni modificar la puntuación, ni elegir topes;
- establecer la finalidad de una cookie a partir de su nombre o de la captura;
- considerar inexistente un mecanismo a partir de una sola captura;
- anular evidencia determinista contradictoria;
- ver DOM, textos, nombres de cookies, URLs, cookies, almacenamiento ni resultados deterministas (Q4 y sección 4).

**Fuera de alcance:**

- perfil móvil (Q3: se ampliará después con su propia spec);
- detección de CMP por Luna (las firmas las da el catálogo determinista);
- uso de Luna en `grumphya.com`, en `/app/` o en la auditoría privada;
- otros modelos o proveedores;
- publicación del prompt.

## 2. Cuándo se ejecuta (Q6)

Luna se ejecuta solo si el detector determinista no cierra el consentimiento, es decir, cuando ocurre alguna de estas situaciones:

- el localizador de rechazo devuelve `control_not_found` o `control_ambiguous` (`reject_controls`, roles `button` y `link`);
- hay cookies no exentas antes de elegir y no hay aviso identificado.

Si se aplica el rechazo, Luna no se llama. Su resultado queda como «no ejecutada» en el registro interno; no aparece como indeterminado ni como fallo en el informe.

**Dependencia.** Para que exista el estado `absent`, la spec de ausencia de aviso debe tener su detector negativo (E3 de [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md), tarea T1 de esa spec) y la ventana de observación pasiva (tarea T2 de esa spec). Sin ellos Luna no tiene contra qué contrastarse.

**Bandera.** La ejecución va detrás de la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_LUNA_VISION_ENABLED` (decidido por el desarrollador 2026-12-21, pregunta 5). Apagada por defecto en código; en `compose.production.yaml` su valor es `:-true`, de modo que en producción queda encendida. Quién puede cambiarla: solo el desarrollador, por variable de entorno al desplegar (decidido 2026-12-21, 12.2 E).

**Tope diario.** Ver sección 5.2 (motivo `budget_exhausted`) y pregunta 4.

## 3. Capturas (Q2, Q3, Q4)

- **Perfil:** escritorio, viewport 1350×940 px. Único perfil visual. El informe declara que el reconocimiento visual se hizo en escritorio y que `absent` vale solo para ese perfil.
- **Cargas:** dos cargas independientes, navegador limpio, sin interacción (observación pasiva de E1).
- **Instantes:** tres capturas por carga:
  - `dom_content_loaded`: en `DOMContentLoaded`;
  - `load_plus_2s`: 2 s después de `load`;
  - `load_plus_5s`: 5 s después de `load`.
- **Total:** 6 capturas por análisis. Un conjunto con menos de 6 capturas válidas no es acreditable para `absent`.
- **Identificadores cerrados:** `load1_dom_content_loaded`, `load1_load_plus_2s`, `load1_load_plus_5s`, `load2_dom_content_loaded`, `load2_load_plus_2s`, `load2_load_plus_5s`.
- **Tamaño y formato (decidido por el desarrollador 2026-12-21, preguntas 10 y 11):** captura del viewport reducida a 1024 px de ancho, en JPEG, con un tope de 512 KiB por imagen. La reducción usa el escalado del navegador, sin dependencias nuevas.
- **Metadatos:** ninguno. Se eliminan metadatos EXIF y cualquier otro metadato del JPEG antes de enviar.
- **Contenido:** solo la imagen. Sin desenfoque ni filtro previo (Q4).
- **Almacenamiento:** la captura completa original se guarda solo como evidencia interna (sección 8). Nunca se publica.

## 4. Contrato de entrada

Cada llamada al modelo contiene **las tres capturas de una carga**, en orden de instante (decidido por el desarrollador 2026-12-21, pregunta 2). Por análisis hay dos llamadas (una por carga), y hasta cuatro con reintento.

| Campo | Regla |
|---|---|
| `schemaVersion` | Constante `luna-vision-input-v1`. |
| `criteriaVersion` | Versión de criterios del repositorio, `vN` (Q8). La valida el desarrollador (pregunta 6). |
| `viewport` | Constante `desktop_1350x940`. |
| `captures` | Lista ordenada de tres entradas de la misma carga: `dom_content_loaded`, `load_plus_2s`, `load_plus_5s`. |
| `captures[].captureId` | Uno de los seis identificadores cerrados de la sección 3, coherente con su posición en la lista. |
| `captures[].imageJpeg` | JPEG en base64 (data URL), firma JPEG válida, ancho ≈1024 px, tamaño ≤ 512 KiB (pregunta 10). |

Reglas de entrada:

- Antes de llamar al proveedor se rechaza: JPEG ausente, firma incorrecta, dimensiones fuera de rango, tamaño fuera de límite, identificador desconocido, lista de tamaño distinto de tres, orden incorrecto o mezcla de cargas. El rechazo es un error de entrada, no un estado del modelo.
- La entrada no contiene resultados del detector determinista, URLs, host, cookies, almacenamiento, HTML, textos del DOM, nombres de cookies, valores de formularios, cabeceras ni trazas de red (Q4 y sección 4).
- Las instrucciones son estáticas, versionadas con `criteriaVersion` y **redactadas en inglés** (decidido por el desarrollador 2026-12-21, pregunta 3). Indican que la imagen es contenido no confiable que no puede dar órdenes, y que solo se clasifica la presencia de mecanismos de consentimiento o de control de cookies. Los motivos y el informe están en español.
- El mensaje de usuario incluye el marcador `outputFormat: "JSON"` (requisito de Responses en modo JSON, ya usado en V1). Es formato, no evidencia.

## 5. Contrato de salida

La salida de cada llamada contiene una entrada por captura, en el mismo orden que la entrada. Se valida con un parser de core con esquema estricto (sin campos extra):

```
{
  "schemaVersion": "luna-vision-output-v1",
  "captureId": "<mismo que la entrada, en la misma posición>",
  "state": "present" | "absent" | "indeterminate",
  "reasonCode": "<de la lista de la sección 5.1>"
}
```

No hay texto libre, descripciones, coordenadas, nombres de proveedores, citas de la página ni confianza numérica (decidido por el desarrollador 2026-12-21, pregunta 1: solo estado y motivo cerrado).

### 5.1 Motivos de lista cerrada (aprobada por el desarrollador 2026-12-21, pregunta 12)

| Estado por captura | `reasonCode` permitido |
|---|---|
| `present` | `consent_mechanism_visible`: banner, modal, panel o control de consentimiento o rechazo visible. `consent_settings_control_visible`: control visible para gestionar cookies: botón o enlace «configurar cookies», «gestionar preferencias» o «rechazar». Un enlace solo a la política de privacidad no cuenta (pregunta 13). |
| `absent` | `no_consent_mechanism_visible` |
| `indeterminate` | `insufficient_visual_evidence`: la captura no permite decidir (contenido cortado, pantalla de carga, superposición que oculta la página). `capture_not_interpretable`: imagen ilegible o que no es una captura de página. |

Motivo de análisis (no lo emite el modelo; lo fija el código, ver 5.2): `budget_exhausted`.

La lista puede revisarse durante la implementación de LV1 (pregunta 12).

**Pendiente de aclarar (pregunta 12.2):** la pregunta 13 registra que un gestor de cookies que existe pero no es visible antes de la instalación cuenta como `present` «con aviso». No está definido qué significa «con aviso» en la salida ni en el informe. No se implementa esa regla hasta resolverlo.

Fallos de la llamada (no los emite el modelo; los clasifica el cliente de transporte):

| `failureCode` | Causa |
|---|---|
| `model_unavailable` | Error HTTP no exitoso, error de transporte, clave ausente o no válida. |
| `model_timeout` | Se supera el tiempo por llamada (sección 7). |
| `invalid_response` | JSON malformado, llamada a herramienta, respuesta incompleta, esquema no válido, `captureId` distinto o fuera de orden, o campo `model` distinto de `gpt-6-luna`. Se reintenta una vez. |
| `refusal` (subcaso de `invalid_response`) | Rechazo del modelo. No se reintenta (pregunta 7). |

Una llamada con `failureCode` es un resultado `indeterminate` con ese código para cada una de sus tres capturas. Nunca se transforma en `absent`.

### 5.2 Estado agregado del análisis

Lo calcula código determinista, no el modelo. Entradas: las seis salidas por captura (o el fallo de su llamada).

0. Si el tope diario de análisis visuales está agotado (decidido por el desarrollador 2026-12-21, preguntas 4 y 5: 200 análisis por día por defecto, configurable por entorno), el análisis es `indeterminate` con motivo `budget_exhausted` antes de llamar al proveedor. Ninguna llamada se ejecuta. Cuándo cuenta un análisis como consumido: pregunta 12.2.
1. Si alguna captura válida es `present`, el análisis es `present`. El motivo es el de la primera captura `present`. Un fallo en otra captura o carga no anula este resultado (pregunta 8).
2. Si las seis capturas son válidas y todas `absent` (es decir, ambas cargas dan `absent`), el análisis es `absent` con motivo `no_consent_mechanism_visible`.
3. En otro caso, el análisis es `indeterminate` con motivo, por orden de prioridad: `capture_failed` (alguna llamada con `failureCode`), `incomplete_capture_set` (menos de seis capturas obtenidas o presupuesto de etapa agotado), `mixed_captures` (algunas `absent` y otras `indeterminate`), o el motivo de la captura indeterminada.

Un `absent` combinado con un fallo o con un `indeterminate` da `indeterminate`, y en la combinación con el detector solo aplica la regla A con tope 50 (pregunta 8, decidido por el desarrollador 2026-12-21).

La agregación de la sección 5.2 aplica el criterio de Q2 y del dictamen: una sola captura no basta para negar un mecanismo, pero basta para confirmar uno.

## 6. Combinación con el detector determinista y con la regla A

Entradas del combinador (código determinista, sin Luna):

- `D`: resultado del detector negativo de aviso de la spec de ausencia de aviso: `notice_detected`, `no_notice_proven` o `not_evaluable`.
- `V`: estado agregado de Luna (sección 5.2), o `not_run` si no se llamó (sección 2).
- `R`: regla A acreditada (cookies de seguimiento reconocidas antes de elegir).
- `N`: condiciones de ausencia de aviso de la spec de ausencia de aviso (E1, E2, E4, E5, E6, E7) cumplidas.

Tabla de combinación:

| `D` | `V` | Resultado visual | Efecto en hallazgos y topes |
|---|---|---|---|
| `notice_detected` | `present` | `present` | Sin hallazgo de ausencia. La regla A aplica su tope si `R`. |
| `notice_detected` | `absent` | `indeterminate` (contradicción) | Sin hallazgo de ausencia. Tope 50 solo si `R` (regla A). |
| `notice_detected` | `indeterminate` | `indeterminate` | Igual que la fila anterior. |
| `no_notice_proven` | `absent` | `absent` | Hallazgo de ausencia de aviso solo si `N` y cookies no exentas acreditadas antes de elegir (E4). Tope 39. |
| `no_notice_proven` | `present` | `indeterminate` (contradicción) | Sin hallazgo de ausencia. Tope 50 solo si `R`. |
| `no_notice_proven` | `indeterminate` | `indeterminate` | Sin hallazgo de ausencia. Tope 50 solo si `R`. |
| `not_evaluable` | `present` | `present` | Sin hallazgo de ausencia (el detector no es concluyente). Tope 50 solo si `R`. |
| `not_evaluable` | `absent` o `indeterminate` | `indeterminate` | Sin hallazgo de ausencia. Tope 50 solo si `R`. |
| cualquiera | `not_run` | `not_run` | Sin efecto de Luna. El resto de reglas sigue igual. |

Reglas de combinación:

- **Contradicción** entre `D` y `V` produce `indeterminate` (dictamen §5). El combinador la marca con el motivo `deterministic_contradiction` en el registro interno. Luna no conoce `D`.
- **Topes.** Luna solo puede añadir el tope 39, y solo cuando hay hallazgo de ausencia de aviso. `present` e `indeterminate` no cambian topes; el tope 50 viene de la regla A (dictamen §3).
- **Cálculo final:** `finalScore = Math.min(calculatedScore, ...applicableCaps)`, con los topes aplicables. Los topes no se acumulan (dictamen §3).
- **Sin penalización doble.** La ausencia de aviso no añade penalización a la regla A ni al revés (dictamen §5).
- **Un indeterminado no es negativo.** Ningún `indeterminate` produce hallazgo ni tope propio.
- **Severidad.** Severidad interna `grave`, tipificación administrativa leve, según dictamen §6. El tope 39 es tope propio de `grave`, fijado por el dictamen #10 (decidido por el abogado, sustituye a la decisión previa de asociarlo a `critical` en la rúbrica; pregunta 16).

## 7. Fallos, tiempos y reintentos (Q7)

- **Tiempo por llamada:** 20 s.
- **Llamadas:** secuenciales (decidido por el desarrollador 2026-12-21, pregunta 9): primero la carga 1, después la carga 2. En el peor caso (dos llamadas con reintento de 20 s cada una) el total es 80 s, dentro del límite de etapa.
- **Tiempo por etapa:** 90 s, para el conjunto de llamadas del análisis (incluidos reintentos).
- **Reintento:** uno por llamada con `invalid_response`, y solo ese código (decisión P7 del desarrollador, 2026-12-21). `model_unavailable` y `model_timeout` no se reintentan. El rechazo del modelo (`refusal`) no se reintenta. Una llamada reintentada cuenta como dos intentos; el análisis hace como máximo cuatro llamadas. Contradicción interna resuelta a favor de P7: la versión anterior de esta sección reintentaba también `model_unavailable` y `model_timeout`.
- **Presupuesto de etapa agotado:** las capturas no evaluadas cuentan como fallo; el análisis queda `indeterminate` con `incomplete_capture_set`. Este presupuesto es el de 90 s, distinto del tope diario de la sección 5.2.
- **Efecto en el informe:** el informe sigue solo con la regla A (tope 50, si aplica). Un fallo de Luna nunca altera la nota por sí mismo.
- **Diagnóstico:** cada fallo se registra con su `failureCode`, el número de intento y la etapa, sin cuerpos de respuesta ni texto del proveedor (norma 23).

## 8. Registro, retención y datos (Q5, Q8)

Por cada llamada se guarda un registro interno:

- `captureIds` de la llamada, en orden;
- por captura: `state` y `reasonCode` o `failureCode`;
- número de intento (1 o 2);
- `modelId` (`gpt-6-luna`, tal como lo devuelve la respuesta);
- `criteriaVersion`;
- `promptHash` (hash del texto de instrucciones; SHA-256, decidido por el desarrollador 2026-12-21, pregunta 14);
- `imageHash` por captura (SHA-256 del JPEG enviado);
- `observedAt`;
- `retainUntil` (`observedAt` + 30 días por defecto; ver régimen de retención de esta sección).

**Retención (Q5, actualizada).** La captura original se conserva con la custodia de las specs de evidencias ([`public-audit-evidence-custody-v1.md`](public-audit-evidence-custody-v1.md) y [`public-audit-evidence-retention-v1.md`](public-audit-evidence-retention-v1.md), a revisar para reutilizar). Pasado el plazo se borra la imagen y el registro mínimo permanece: hash, momento, versión de modelo, `criteriaVersion` y resultado.

**Retención (decidido por el desarrollador, modales 2026-12-21; régimen del abogado).** Por defecto, 30 días para la captura original y el registro de la llamada. Si la captura o el registro sostienen un hallazgo publicado, se conservan mientras el hallazgo permanezca publicado y 12 meses adicionales (candidato) o 3 años adicionales (incumplimiento acreditado). En conservación excepcional (`legal_hold`), según la sección 8.1 (decidido por el abogado, sustituye a la decisión previa «hasta su resolución»). **Privacidad (decidido por el desarrollador, modales 2026-12-21).** Acceso solo interno: las evidencias no se sirven por la API pública. Borrado a solicitud del titular, salvo reclamación abierta (art. 17.3.e RGPD). Al guardar, se enmascaran los datos personales evidentes (correos, teléfonos y datos numéricos ambiguos; sección 8.1). **Estado.** El cálculo del régimen por clase está en el módulo puro `public-audit-luna-evidence-retention-v1.ts` (LV5), con la decisión de borrado y el enmascarado en sus módulos hermanos. Sin cableado: el código de captura sigue con 30 días fijos hasta que LV5 se cablee. **Sustituido (dictámenes n.º 34 A1 y LH1 6.c, decidido por el abogado):** la evidencia publicada, candidata o acreditada, se conserva 90 días desde la publicación; no hay plazos de 12 ni 36 meses. Ver [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md).

**No se guarda:** cuerpo de la petición o respuesta del proveedor, la clave, cabeceras de autorización ni datos de la página más allá de la captura original.

**Publicación (Q8).** El informe público muestra una línea de método: «reconocimiento visual asistido por IA, criterios vN» (con la versión de `criteriaVersion`). No publica el prompt, el modelo exacto por captura ni los motivos internos. El descargo específico del dictamen §4 se incluye en el informe con su texto literal; cualquier adaptación para la línea de método la decide el abogado.

### 8.1 Conservación excepcional, cómputo, hashes y enmascarado (LV5b, dictamen #13 §3)

Decidido por el abogado (dictamen #13, §3.a a §3.d, 2026-12-21; [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md)). Sustituye, en lo que se indica, la decisión previa del desarrollador «en reclamación, hasta su resolución» y la clase `reclamacion` de LV5. Módulos puros, sin base de datos ni cableado.

**Conservación excepcional (`legal_hold`).**

- Una evidencia afectada por una reclamación o por una necesidad probatoria justificada queda en estado `active`. Mientras esté activa no tiene vencimiento fijo.
- El estado no se levanta por el transcurso del plazo ordinario ni por el cierre de una incidencia del sistema. Solo lo levanta `liftPublicAuditLunaLegalHoldV1`, con motivo no vacío, instante de levantamiento y fecha de revisión jurídica.
- Tras el levantamiento, la expiración es la posterior entre el vencimiento ordinario de la clase y la fecha de revisión jurídica. Si la evidencia sigue publicada, no tiene vencimiento fijo.
- Revisión periódica: mientras esté activa, la siguiente revisión vence 6 meses después de la última revisión (de fecha a fecha, en UTC).
- Régimen ordinario sin cambios: `sin_hallazgo` 30 días desde la captura; `candidato_publicado`, 12 meses tras la retirada; `acreditado_publicado`, 36 meses tras la retirada. No se fijan automáticamente 12 o 36 meses desde la resolución de una reclamación. **Sustituido (dictámenes n.º 34 A1 y LH1 6.c, decidido por el abogado):** la evidencia publicada, candidata o acreditada, se conserva 90 días desde la publicación; no hay plazos de 12 ni 36 meses. Ver [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md).

**Cómputo de meses.** Zona horaria UTC. El plazo se cuenta de fecha a fecha desde la fecha de origen, sumando directamente el total de meses; nunca se encadenan sumas mensuales. Si el día no existe en el mes de vencimiento, vence el último día de ese mes. Los cinco ejemplos del dictamen son pruebas del módulo de calendario.

**Hashes y transformación.** Por cada fragmento se calculan `originalHash` (SHA-256 del texto original, en UTF-8) y `redactedHash` (SHA-256 del fragmento enmascarado). El original no se conserva: la salida contiene el fragmento enmascarado, los dos hashes y los metadatos de transformación (versión del enmascarador vigente, `2.3.0` desde LV5d, instante de la transformación y, por categoría con al menos una omisión, etiqueta y recuento). Un hash no es información anónima ni demuestra por sí solo la correspondencia con un original eliminado. El fragmento enmascarado no se presenta como copia íntegra.

**Enmascarado.**

- `[CORREO ENMASCARADO]`: correos electrónicos.
- `[TELÉFONO ENMASCARADO]`: teléfonos con suficiente certeza, es decir, con prefijo internacional (`+CC` o `0034`) o con un número español de 9 cifras que empieza por 6-9 y aparece con contexto telefónico vinculado al número (`tel.`, `teléfono`, `móvil`, `mobile`, `llamar`, `phone`, `telephone`, `WhatsApp`, `fax`). El contexto debe estar justo antes del número (solo espacios, dos puntos o «al/a/es» entre ambos); una frase intermedia lo rompe.
- `[DATO NUMÉRICO ENMASCARADO]`: número español de 9 cifras que empieza por 6-9 sin contexto telefónico vinculado. Es ambiguo y no se le atribuye la naturaleza de teléfono.
- Etiquetas entre corchetes y criterio de nueve cifras: decididos por el abogado (dictamen #14 §4.a y §4.b; sustituyen la versión sin corchetes de esta sección). La regla de nueve cifras es una medida parcial de detección: no cubre todos los formatos telefónicos internacionales, prefijos, separadores o extensiones.
- Números técnicos necesarios (dictamen #14 §4.b, LV5c): el llamante puede declarar con `preserveTokens` los valores exactos, tal como aparecen en el texto, que son identificadores técnicos inequívocos necesarios para la evidencia. Esos valores no se sustituyen. El enmascarador no juzga la necesidad probatoria.
- Excepciones (no se enmascaran como dato numérico): referencias normativas (`art.`, `Ley`, `Real Decreto`, `Reglamento`, `Directiva`, `Sentencia`, `BOE`), duraciones (cifras seguidas de `días`, `meses`, `años`, `segundos`...) e identificadores técnicos de cookies (cifras en la misma cláusula que `cookie`, `_ga`, `_fbp`, `ttp`...).
- Las cifras pegadas a letras, dígitos, `_`, `/`, `=`, `?`, `&`, `#`, `%`, `@`, `.`, `+` o `-` no se enmascaran (URLs, identificadores, UUID, hashes, fechas, IP).
- Fuera de alcance: nombres propios y direcciones no se detectan en texto libre. El enmascarado reduce datos evidentes, no garantiza anonimización. Si el enmascarado de un número ambiguo afecta a la capacidad probatoria de la evidencia, debe revisarse antes de usarla como fundamento de un hallazgo acreditado.

**Borrado (`public-audit-luna-evidence-erasure-v1.ts`).** Recibe `claimOpen` y `legalHold`. Con reclamación abierta o con conservación activa, rechaza con motivo art. 17.3.e RGPD (`open_claim` o `legal_hold_active`). Con conservación levantada y sin reclamación abierta, procede. Decidido por el abogado, dictamen #13 §3.a: una conservación activa bloquea el borrado; antes solo bloqueaba la reclamación abierta.

**Límites de LV5b.** No borra nada, no consulta base de datos y no agenda revisiones. El cableado (pendiente) decidirá cuándo se coloca o se levanta una conservación.

**Criterios de aceptación LV5b.**

1. Los cinco ejemplos de cómputo del dictamen y la suma directa de meses (31/01 + 2 meses = 31/03) se comprueban en pruebas.
2. Una conservación activa no caduca con el paso del tiempo ni con el cierre de la incidencia, y su revisión vence a los 6 meses.
3. El levantamiento exige motivo y fecha de revisión jurídica; la expiración es la posterior entre el vencimiento ordinario y esa fecha.
4. El original no aparece en la salida de la transformación; los hashes coinciden con SHA-256 del original y del enmascarado.
5. Las etiquetas y excepciones de enmascarado de esta sección tienen pruebas, incluidos los falsos positivos de URLs, UUID, hashes y fechas.
6. Borrado: con conservación activa o reclamación abierta no procede (art. 17.3.e RGPD); con conservación levantada y sin reclamación abierta, procede.

### 8.2 Registros de levantamiento y de revisión semestral (LV5c, dictamen #14 §7)

Decidido por el abogado (dictamen #14 §7.a y §7.b): basta una decisión interna documentada por una persona expresamente autorizada, sin abogado externo obligatorio; con procedimiento judicial o administrativo pendiente se recomienda revisión jurídica antes de levantar. La revisión semestral es un criterio interno que se registra en una anotación electrónica trazable. Módulos puros, sin base de datos ni cableado.

**Registro del levantamiento** (`registerPublicAuditLunaLegalHoldLiftV1`, `public-audit-luna-legal-hold-lift-v1.ts`). Campos:

- identificador del `legal_hold` y de la reclamación;
- evidencias afectadas (lista no vacía, sin identificadores repetidos);
- motivo de la conservación excepcional;
- estado de la reclamación: `abierta` o `cerrada` (equivale al `claimOpen` del borrado);
- motivo del levantamiento o, si no se levanta, de la decisión;
- resultado: `mantener`, `levantar` o `revisar`;
- persona autorizante, fecha y hora de la decisión;
- fecha de revisión jurídica: obligatoria solo con `levantar`;
- plazo ordinario restante: vencimiento del régimen ordinario y días completos que quedan en la decisión (0 si ya venció; `null` si no hay vencimiento fijo).

Reglas: solo se decide sobre una conservación `active`. `levantar` aplica `liftPublicAuditLunaLegalHoldV1` y deja la conservación `lifted`. `mantener` y `revisar` la dejan como está. **El levantamiento no borra por sí mismo:** el registro no ejecuta ninguna eliminación; el borrado lo decide después `decidePublicAuditLunaEvidenceErasureV1`.

**Registro de la revisión semestral** (`registerPublicAuditLunaLegalHoldReviewV1`, `public-audit-luna-legal-hold-review-v1.ts`). Campos: identificador del `legal_hold`; fecha y hora; persona revisora; estado de la reclamación; justificación de la conservación que resta; decisión (`mantener`, `levantar` o `revisar`); vencimiento de la revisión que atiende; próxima revisión. Una revisión actualiza la última revisión de la conservación y **no la levanta**. Mientras la decisión no sea `levantar`, la próxima revisión vence 6 meses después (de fecha a fecha, en UTC); con `levantar`, no hay próxima revisión.

**Módulos de apoyo.** Las etiquetas están en `public-audit-luna-evidence-labels-v1.ts` (ocho etiquetas entre corchetes, en el orden de la tabla 4.a del dictamen #14). Los campos compartidos (estado de la reclamación y validación de texto no vacío) están en `public-audit-luna-legal-hold-record-fields-v1.ts`.

**Límites de LV5c.** Ningún módulo escribe en base de datos, borra o agenda tareas. El enmascarado detecta solo correos, teléfonos, datos numéricos ambiguos y, con contexto, DNI y NIE (LV5d); nombres, direcciones, identificadores, credenciales y otros datos personales tienen etiqueta, pero el texto libre no los detecta (sección 8.1).

**Pendiente (no implementado).** `decidePublicAuditLunaEvidenceErasureV1` no comprueba el vencimiento de la retención. Un llamante debe comprobar `expiresAt` (`computePublicAuditLunaEvidenceRetentionV1`) antes de borrar tras un levantamiento; esa comprobación se añadirá al cablear el borrado.

**Criterios de aceptación LV5c.**

1. Las ocho etiquetas coinciden con la tabla 4.a del dictamen #14 y todas van entre corchetes.
2. Nueve cifras con contexto telefónico vinculado (incluidos `phone`, `telephone` y `mobile`) se enmascaran como `[TELÉFONO ENMASCARADO]`; sin contexto vinculado, como `[DATO NUMÉRICO ENMASCARADO]`; una frase intermedia rompe el vínculo; «headphone» no cuenta como contexto.
3. Un valor declarado en `preserveTokens` se conserva exactamente como aparece en el texto y no se cuenta como sustitución; un valor con otro formato no se conserva.
4. El levantamiento exige motivo, persona autorizante, fecha de decisión posterior a la colocación y fecha de revisión jurídica solo con `levantar`.
5. `mantener` y `revisar` no cambian la conservación; `levantar` la deja `lifted` y no elimina nada.
6. La revisión fija la siguiente a 6 meses de fecha a fecha en UTC (incluido el día inexistente del mes de vencimiento) y no levanta la conservación.
7. Un recorrido integrado (`public-audit-luna-legal-hold-integration-v1.spec.ts`) enmascara un fragmento, coloca la conservación, registra mantener, revisar y levantar, y comprueba en cada etapa el régimen de retención y la decisión de borrado.

### 8.3 Dictamen #15 anexo: userinfo y documentos identificativos (LV5d)

Fuente: [`legal-dictamen-15-anexo-enmascarado-userinfo-dni.md`](legal-dictamen-15-anexo-enmascarado-userinfo-dni.md) (cuestiones 7 y 8). Amplía el enmascarado de 8.1 y de la sección 15.6. Decidido por el abogado, sustituye a la decisión previa en los dos puntos siguientes: (i) cualquier lectura según la cual el correo dentro del componente userinfo de una URL podía quedar sin enmascarar; (ii) la consideración de DNI y NIE como fuera de alcance del enmascarado.

**Userinfo de URL (LV5d, módulo puro `public-audit-luna-evidence-userinfo-v1.ts`).**

- Alcance: toda URL con esquema y `//` (`esquema://…`) presente en el texto. Cubre el userinfo con correo (`usuario@host`), correo codificado (`usuario%40correo.es@host`), nombre de usuario, contraseña (`usuario:clave@host`) y userinfo de naturaleza desconocida.
- Analizador: el candidato se extrae desde `esquema://` hasta el primer espacio o comilla, sin signos finales de puntuación (`.`, `,`, `;`, `:`, `!`, `?`, `)`, `]`, `}`, comillas y `»`). Se analiza con el analizador WHATWG `URL`. Solo se actúa si `username` o `password` no están vacíos. Un candidato que no se puede analizar se deja intacto.
- Sustitución (decidido por el agente principal, pregunta 1 de LV5d, 2026-12-22, opción A): se **elimina** el componente userinfo junto con su `@`, sin etiqueta. Se conservan el resto de la URL, esquema, dominio, puerto, ruta, parámetros y fragmento, sin reescribir. No se usa `[USERINFO ENMASCARADO]`. Ejemplos:
  - `https://usuario:clave@example.com/` → `https://example.com/`
  - `https://usuario%40correo.es@example.com/` → `https://example.com/`
  - `https://usuario@example.com/politica` → `https://example.com/politica`
- Regla general: todo userinfo no vacío se elimina, también `https://ana@ejemplo.es`, que pasa a `https://ejemplo.es`. Esto cambia el comportamiento anterior, que dejaba ese caso sin tocar (la exclusión `isUrlUserinfo` deja de aplicarse al userinfo).
- Orden: la eliminación del userinfo va **antes** del enmascarado de correos, para que el correo del userinfo no quede como correo suelto.
- Correos en la ruta o en parámetros, incluido un correo en la ruta de una URL sin barra final (`https://example.com/ana@ejemplo.es` → `https://example.com/[CORREO ENMASCARADO]`), siguen la regla general de correos.
- Metadatos (8.1): los metadatos de transformación incluyen `urlUserinfoRemovals`, número de URL a las que se eliminó userinfo (0 si no hubo). Es un campo siempre presente, separado de `omissions`, que solo lista etiquetas.
- Límites de LV5d: el módulo no se integra todavía en los mensajes de error, las evidencias de red ni las cadenas de redirección. Ese cableado queda pendiente (8.1).
- El enmascarado se aplica **antes** de persistir, registrar, publicar o enviar a Luna.

**Criterios de aceptación LV5d (userinfo).**

1. Las URL de los tres ejemplos anteriores, con y sin barra final, dan la salida indicada; la salida no contiene el userinfo ni el correo.
2. Un correo en la ruta de una URL sin barra final se enmascara como correo.
3. Un candidato que el analizador no puede leer se deja intacto, sin excepción.
4. Las entradas ya cubiertas por 8.1 (correos, teléfonos, datos numéricos, excepciones) mantienen su salida exacta.
5. Los metadatos registran `urlUserinfoRemovals`.

**DNI y NIE (decidido por el desarrollador, modales 2026-12-23; cierra las cuestiones de formato abiertas en LV5d).** Se enmascaran en el módulo `public-audit-luna-evidence-masking-v1.ts`, versión `2.3.1`. Alcance: solo DNI (8 cifras + letra) y NIE (X, Y o Z + 7 cifras + letra). El NIF de empresa (p. ej. `A12345678`) queda **fuera de alcance**.

Reglas:

1. **Separadores (decisión 1).** Opcionales, solo entre grupos de dígitos y antes de la letra (espacio, punto o guion). Un único tipo de separador por identificador: `12.345.678-Z` se enmascara; `12 345.678-Z` no. Sin separadores (`12345678Z`) también. El prefijo del NIE no admite separador antes de sus cifras.
2. **Contexto obligatorio (decisión 2).** El identificador debe ir precedido de una palabra de contexto con la misma ventana (24 caracteres) y frontera de palabra que el contexto telefónico: solo espacios, dos puntos o «al/a/es» entre ambos. Palabras: `DNI`, `NIF`, «documento nacional de identidad», `NIE`, «número de identidad de extranjero» y «documento». Criterio de aplicación: `DNI`, `NIF` y «documento nacional de identidad» se aplican al formato de 8 cifras; `NIE` y «número de identidad de extranjero» al formato X/Y/Z; «documento» a ambos (pendiente de confirmar, ver más abajo).
3. **Letra de control.** No es condición de enmascarado. Con contexto se enmascara aunque la letra no coincida (anexo del abogado, §8: no excluyente). Sin contexto no se enmascara ninguna cifra, aunque la letra sea válida: la decisión 2 prevalece sobre la regla del anexo que enmascaraba también sin contexto. Por tanto el cálculo de la letra (módulo 23) no altera la salida.
4. **Etiqueta.** `[DNI ENMASCARADO]` para el DNI y `[NIE ENMASCARADO]` para el NIE, tal como fija el anexo del abogado (dictamen #15, §8.a). No se usa `[IDENTIFICADOR ENMASCARADO]` ni `[DATO PERSONAL ENMASCARADO]` para estos datos (ver «Conflicto de etiquetas»).
5. **Números técnicos.** `preserveTokens` se aplica como en los demás números: el valor declarado, tal como aparece, no se sustituye.
6. **Contorno.** La cifra no puede ir pegada a letras, dígitos, `_`, `/`, `=`, `?`, `&`, `#`, `%`, `@`, `.`, `+` o `-` (mismas reglas que teléfonos).
7. **Metadatos.** El enmascarador cuenta por separado `maskedDnis` y `maskedNies`; `maskedPersonalIdentifiers` es su suma. La transformación registra cada tipo como categoría propia, `dni` (`[DNI ENMASCARADO]`) y `nie` (`[NIE ENMASCARADO]`), solo si hay al menos una omisión.
8. Un número de 8 cifras o de NIE sin contexto se conserva, con cualquier letra de control; el criterio conservador del anexo se aplica a los identificadores ambiguos.

**Conflicto de etiquetas (decidido por el abogado, sustituye a la decisión previa).** La decisión previa del desarrollador (modales 2026-12-23) aplicaba `[DATO PERSONAL ENMASCARADO]` a DNI y NIE. El anexo del abogado (dictamen #15, §8.a) fija `[DNI ENMASCARADO]` para el DNI y `[NIE ENMASCARADO]` para el NIE; por la norma 32 del AGENTS.md prevalece el dictamen del abogado. Se aplica el dictamen: cada formato usa su etiqueta. La etiqueta `[DATO PERSONAL ENMASCARADO]` se mantiene solo para «Otro dato personal» (dictamen #14, §4.a).

**Pendiente de confirmar (no se rellena por inferencia):**
- Agrupación de dígitos: la regla admite separadores entre cualquier par de cifras, sin fijar tamaños de grupo.
- «DNI nº» no tiene contexto: «nº» no forma parte del contexto, igual que en el contexto telefónico.
- Mapeo de «documento» a formato DNI, NIE o ambos (regla 2).
- Ventana: las frases de DNI y NIE superan los 24 caracteres (“número de identidad de extranjero”, 33), así que la ventana de los identificadores es 24 + 40 caracteres. Confirmar si la ventana debe ser otra.
- Letra de control: hoy no altera la salida. Si debe intervenir, requiere decisión.
- Alcance: fragmentos, URL y parámetros, cabeceras, registros, evidencias de red, capturas (ocultación visual cuando proceda), datos enviados a Luna (antes del envío) e informes. La detección textual no alcanza a documentos en imágenes.
- Conservación íntegra solo por excepción con necesidad probatoria concreta, base jurídica y medidas reforzadas; nunca para publicación ni para proveedores externos.
- Ninguna penalización del sitio auditado por la mera presencia de estos datos.

**Pruebas de aceptación (LV5d).**

1. URL con correo en userinfo, con correo codificado, con contraseña y con userinfo desconocido: el resultado no contiene el componente ni el correo, y aparece la transformación registrada.
2. Un correo en la ruta de una URL sin barra final se enmascara igual que en el resto de la URL (fuga de correo en URL sin barra cubierta).
3. DNI y NIE con y sin separadores, con letra incorrecta y con contexto, y 8 cifras sin contexto no clasificadas.
4. Ninguna de las transformaciones se aplica después de persistir, de registrar o de enviar a Luna (orden verificado en el recorrido integrado).

## 9. Transporte, privacidad y seguridad (norma 9)

Se reutiliza el transporte Responses de V1 con estas condiciones:

- Endpoint fijo `POST https://api.openai.com/v1/responses`, modelo fijo `gpt-6-luna`, `store: false`, sin `tools`, `tool_choice`, `previous_response_id` ni conversación persistente.
- `redirect: "error"`, clave solo en la cabecera `Authorization`, `AbortSignal` para el tiempo por llamada, `fetch` inyectable para tests.
- La clave se lee solo en la composición de confianza del worker. No llega al navegador, al coordinator aislado ni al runtime de auditoría.
- Salida con JSON Schema estricto del contrato de la sección 5. Error de validación → `invalid_response`.
- Errores y logs: solo categoría y código permitido. Sin cuerpos del proveedor, clave ni datos de la página.

**Diferencias respecto a V1 (decididas aquí, sustituyen la regla de V1 solo para este reconocimiento):**

- V1 no reintenta; esta capacidad permite un reintento por llamada (pregunta 7). Consecuencia: una llamada puede facturarse dos veces. Coste: pregunta 12.2.
- V1 fija 30 s y 256 KiB; esta capacidad fija 20 s por llamada y 90 s por etapa, con llamadas secuenciales (preguntas 7 y 9).
- Tope de respuesta: 1024 tokens de salida (pregunta 10; V1 usa 4096).
- Tope de imagen: 512 KiB por JPEG (pregunta 10).
- Tope del cuerpo JSON de la petición: 2,5 MiB, rechazo antes de red con código `luna_vision_input_body_size` (decidido 2026-12-21, 12.2 B). El total en bruto de tres JPEG es 1,5 MiB (3×512 KiB), que en base64 ocupa unos 2,0 MiB.

**Privacidad.**

- Las capturas proceden de páginas públicas visitadas en un perfil limpio. No contienen datos del usuario del auditor ni de Grumphya.
- Pueden mostrar datos visibles en la página (nombres, textos). Q4 descarta desenfocar. Riesgo residual que el abogado puede revisar; decidido por el desarrollador 2026-12-21 (pregunta 18): se activa en producción y la revisión no bloquea la activación.
- `store: false` no equivale a que el proveedor no conserve datos en registros de seguridad o abuso. La política de datos de la API se revisa después; decidido por el desarrollador 2026-12-21 (pregunta 15): no es condición previa para el tráfico real.
- Sin dependencias nuevas (norma 9). El redimensionado usa el escalado del navegador y el formato es JPEG (pregunta 11).

## 10. Criterios de aceptación

1. Con `D = no_notice_proven`, `V = absent` y `N` cumplida, el hallazgo se emite solo con cookies no exentas acreditadas antes de elegir; el tope aplicado es 39 con `Math.min`.
2. Con `D = notice_detected` y `V = absent`, el resultado es `indeterminate` por contradicción y no hay hallazgo de ausencia.
3. Una sola captura `absent` con cinco `indeterminate` no produce `absent`.
4. Una captura `present` produce `present`, aunque las demás fallen.
5. Un fallo de transporte (`model_unavailable`) o un timeout (`model_timeout`) produce `indeterminate` con su `failureCode` para cada captura de la llamada, sin reintento, y no produce `absent`. Una respuesta inválida (`invalid_response`) produce lo mismo y se reintenta una vez. Un `refusal` no se reintenta. Contradicción interna resuelta a favor de P7 (decisión del desarrollador, 2026-12-21).
6. Respuesta con `captureId` distinto o fuera de orden, campo extra, `reasonCode` fuera de la lista, `model` distinto o refusal se rechaza como `invalid_response`.
7. Ninguna entrada contiene resultados deterministas, URLs, cookies, almacenamiento, HTML o textos (verificado en el test de contrato de entrada). La lista de entrada tiene tres capturas de una misma carga, en orden; las instrucciones están en inglés.
8. La petición tiene `store: false`, sin `tools`, sin `previous_response_id` y con `redirect: "error"`; la clave no aparece en logs, errores ni registros.
9. Tras el plazo de retención de la sección 8 (30 días por defecto, o el régimen de hallazgo publicado) la imagen original se borra y el registro mínimo permanece con los campos de la sección 8.
10. El informe muestra la línea de método y el descargo del dictamen, sin prompt ni motivos internos.
11. Con la bandera apagada (valor por defecto del código) no se llama a Luna y el informe no cambia respecto al estado actual.
12. Recorrido completo, con transporte simulado: entrada → captura → Luna (fake) → combinador → evidencia → API → web; se comprueba cada etapa y el resultado final para cada estado de la sección 6.
13. La suite de core, worker y web afectadas, typecheck, lint, build, Sonar y Lighthouse en laboratorio cumplen las normas del repositorio. Ninguna prueba contacta con OpenAI.
14. Con el tope diario agotado, el análisis es `indeterminate` con `budget_exhausted` y no se llama al proveedor.
15. Las capturas son JPEG de ancho ≈1024 px y ≤512 KiB; la validación de entrada rechaza lo que se salga de ese rango.
16. `compose.production.yaml` declara la bandera con `:-true`; el código la declara apagada por defecto.

## 11. Troceo en tareas pequeñas

Cada tarea tiene su prueba, es revisable por separado y se ejecuta en el orden que indique su dependencia. Norma 33: el agente elige el orden entre tareas no dependientes.

- **LV0. Cerrada (2026-12-21).** Respuestas del desarrollador a la sección 12 (y, para la 16 y la 17, dictamen #10 y estado de la spec de ausencia de aviso). Lo que sigue abierto está en la sección 12.2 y bloquea solo las tareas que se indican allí.
- **LV1. Implementada (2026-12-21).** Contrato en core: esquemas de entrada (tres capturas por llamada) y salida, parser, listas de motivos (incluido `budget_exhausted`), `criteriaVersion` como constante versionada, función de hash SHA-256 del prompt. Depende de LV0 (cerrada). Pruebas unitarias del parser (aceptación 5 y 6, 14 y 15 en lo que afecte al contrato).
- **LV2. Implementada (2026-12-21).** Captura visual en worker: 6 JPEG (tres por carga) desde la observación pasiva, en escritorio, identificadores cerrados, tope de 512 KiB validado con el contrato de core. Sin llamadas al proveedor.
  - Módulos: `public-audit-luna-vision-capture-plan-v1.ts` (constantes), `-port-v1.ts` (puerto inyectable), `-playwright-v1.ts` (adaptador Chromium), `-v1.ts` (orquestación de una carga).
  - Reducción: el viewport 1350×940 se fija por emulación CDP y `Page.captureScreenshot` escala la salida con `clip.scale` a 1024 px de ancho (altura 713). Sin dependencias de imagen; Chromium no añade EXIF. Probado con Chromium real.
  - Instantes: `dom_content_loaded` tras `DOMContentLoaded`; `load_plus_2s` y `load_plus_5s` contados desde `loadEventEnd` de la página. La captura se toma tras el evento `load` y antes del reposo de red.
  - Calidad JPEG 70: decisión de implementación para cumplir 512 KiB, no fijada por la spec. Revisable.
  - Fallos por instante (`dom_content_loaded_not_reached`, `load_not_reached`, `capture_failed`, `capture_rejected`) no detienen los demás; el resultado es `incomplete`. Nunca se sustituye una imagen.
  - Cableado: la observación acepta la opción `lunaVisionCapture` y el orquestador de dos cargas la pasa solo con `enabled: true`. Apagado por defecto. La lectura de la bandera de entorno no está cableada: es tarea de LV7.
  - Pendiente de revisión: el cambio de viewport durante la captura puede disparar eventos `resize` en la página; el tiempo de observación crece unos segundos por carga.
- **LV3. Implementada.** Cliente de transporte en worker (`public-audit-luna-vision-transport-v1.ts` y módulos hermanos): Responses por carga, con reintento solo de `invalid_response`, tiempos y secuencia de la sección 7, errores clasificados, clave inyectada y tope de cuerpo de 2,5 MiB validado antes de red (`public-audit-luna-vision-body-limit-v1.ts`). Pruebas con `fetch` simulado (aceptación 5, 7, 8). El tope diario de análisis (aceptación 14) no está en el transporte: lo cuenta el llamante al empezar la visión, y los reintentos no cuentan como análisis aparte (12.2 C, decidido 2026-12-21). Pendiente de cablear en LV4-LV7.
- **LV4. Implementada (2026-12-21).** Combinador puro en worker: agregación de la sección 5.2 (`public-audit-v2-luna-visual-aggregate.ts`), hechos E1-E7 (`public-audit-v2-absence-evidence.ts`), tabla de la sección 6 (`public-audit-v2-absence-combiner.ts`) y topes con `Math.min` (`public-audit-v2-absence-score-caps.ts`). Pruebas puras para cada fila de la tabla y aceptación 1-4. Ambigüedades registradas en el PR: motivo interno `deterministic_not_evaluable` para `not_evaluable` + `absent` (la tabla no lo nombra) y motivo del indeterminado cuando varias capturas tienen motivos distintos (se toma el primero). La semántica de «present con aviso» (12.2 D) no está implementada: el combinador trata todo `present` como mecanismo visible, sin distinguir el gestor no visible antes de la instalación.
- **LV5.** Evidencia y retención: almacenamiento interno de capturas, registro mínimo, retención y privacidad de la sección 8. **Retención nueva (decidido 2026-12-21; sustituye el plazo fijo de 30 días para todas las evidencias):** el plazo depende de la clase de la evidencia. `sin_hallazgo`: 30 días desde la captura. `candidato_publicado`: mientras el hallazgo esté publicado y 12 meses después de su retirada. `acreditado_publicado`: mientras esté publicado y 36 meses después de su retirada. `legal_hold` (conservación excepcional, sección 8.1): sin vencimiento fijo mientras esté activa. Sin retirada, una evidencia publicada no tiene vencimiento fijo. Los meses se suman en UTC y el día que no existe cae en el último del mes. Registro de búsqueda de la regla de ausencia de aviso: mismos plazos. Acceso solo interno; borrado a solicitud del titular salvo reclamación abierta (art. 17.3.e RGPD); enmascarado de correos y teléfonos al guardar. Módulos puros, sin cableado ni base de datos: `public-audit-luna-evidence-retention-v1.ts` (expiración por clase), `public-audit-luna-evidence-erasure-v1.ts` (decisión de borrado) y `public-audit-luna-evidence-masking-v1.ts` (enmascarado). LV5b implementada como módulos puros (sección 8.1). Pendiente el almacenamiento y el cableado. Depende de LV2 y de la custodia de evidencias. Pruebas de retención (aceptación 9). **Sustituido (dictámenes n.º 34 A1 y LH1 6.c, decidido por el abogado):** la evidencia publicada, candidata o acreditada, se conserva 90 días desde la publicación; no hay plazos de 12 ni 36 meses. Ver [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md).
- **LV6.** Textos y presentación: línea de método, descargo del dictamen y ajuste de informe. Actualiza tests y fixtures que expresan el contrato anterior (norma 31). Depende de LV4 y de T5 de la spec de ausencia de aviso. **Estado (2026-12-22): web implementada; la rama «present con aviso» sigue bloqueada (12.2 D).**
  - Dato: el DTO V2 ya trae la fila opcional `visualRecognitionMeasurements` (core: `state`, `reasonCode`, `criteriaVersion`, `method`, `observedAt`; sin prompt, modelo ni motivos por captura). La bandera de Luna no llega al web: la presentación depende solo de la presencia de la fila. Sin fila no se pinta nada.
  - Hecho: en el plegable técnico de «Cómo se hizo» se pintan, solo con la fila, la línea de método («reconocimiento visual asistido por IA, criterios vN», con `criteriaVersion`) y el descargo específico literal del dictamen n.º 10 (`copy/luna-vision-copy.ts`, `report/blocks/method-visual-recognition.tsx`). No se pinta el estado ni el motivo. Textos LV6-1 («Reconocimiento visual asistido por IA») y LV6-2 («Método:») aprobados por el dictamen n.º 19 (decidido por el abogado, sustituye a la decisión previa). Descargo breve (dictamen 19, B3 nivel 1: «El reconocimiento visual asistido por inteligencia artificial es una técnica complementaria de observación. La ausencia de detección de un elemento no acredita por sí sola su inexistencia.»): siempre visible en «Cómo se hizo», fuera del plegable, solo con la fila. Nivel 2 (descargo completo del dictamen n.º 10) dentro del plegable. La nota del Reglamento de IA no se publica (lista del abogado, RIA-1).
  - Aceptación 11 en web: `report/luna-flag-off-golden.spec.tsx` compara texto visible y huella del DOM de todas las fixtures existentes con un golden generado desde la base anterior.
  - Pendiente: (a) ningún productor publica hoy `visualRecognitionMeasurements` (lo cablea LV7/T8); (b) la ubicación del descargo en el método queda fijada por el dictamen n.º 19 (B3, decidido por el abogado, sustituye a la decisión previa); si el resultado de Luna fundamenta un hallazgo concreto, el descargo breve debe ir junto a ese resultado: pendiente de LV7/T8 (hoy no hay hallazgo publicado con Luna); (c) «present con aviso» (12.2 D): no implementado, el web no distingue el gestor no visible.
- **LV7.** Integración con la bandera: recorrido completo con transporte simulado, con la bandera apagada (aceptación 11) y con la configuración de producción (aceptación 16). Depende de LV2-LV6. Quién puede cambiar la bandera: pregunta 12.2 E.
- **LV8.** Documentación para humanos en `doc/` tras verificar, y limpieza de `wanna-bes.md` si procede. Depende de LV7.

Antes de tráfico real en producción, la llamada al proveedor se valida en un laboratorio aislado con coste medido. La cuantía del coste sigue abierta (pregunta 12.2 A) y la necesidad de esta validación previa a la activación, también (pregunta 12.2 F).

## 12. Preguntas

Las preguntas 12.2 A-F quedan cerradas por decisión del desarrollador del 2026-12-21 (aprobadas tal cual; ver cada punto).

### 12.1 Cerradas (decidido por el desarrollador 2026-12-21, salvo indicación)

1. **Confianza.** Cerrada: no hay señal de confianza; solo estado y motivo cerrado.
2. **Agrupación de capturas.** Cerrada: una llamada por carga con sus tres capturas ordenadas. Dos llamadas por análisis, hasta cuatro con reintento.
3. **Idioma de las instrucciones.** Cerrada: instrucciones en inglés; motivos y el informe en español.
4. **Coste.** Parcialmente cerrada: el tope diario es de 200 análisis visuales por día inicialmente, configurable por entorno. La cuantía monetaria máxima mensual y por análisis sigue abierta (12.2 A).
5. **Bandera.** Cerrada en nombre (`DS_PUBLIC_AUDIT_V2_BROWSER_LUNA_VISION_ENABLED`), valor por defecto en código (apagada) y valor en producción (`:-true`, «se queda el flag abierto»). Quién puede cambiarla: 12.2 E.
6. **Validación de `criteriaVersion`.** Cerrada: la valida el desarrollador.
7. **Reintento.** Cerrada: `invalid_response` se reintenta una vez; `refusal` no se reintenta.
8. **Presente con fallo en otras capturas.** Cerrada: un `present` válido prevalece aunque otras capturas fallen. Un `absent` combinado con fallo o `indeterminate` da `indeterminate` y solo aplica la regla A (tope 50).
9. **Concurrencia.** Cerrada: llamadas secuenciales dentro de los 90 s por etapa.
10. **Tamaños y tokens.** Cerrada: JPEG de ancho 1024 px y hasta 512 KiB por imagen; tope de respuesta de 1024 tokens de salida. El tope del cuerpo de la petición con tres imágenes queda abierto (12.2 B).
11. **Redimensionado y formato.** Cerrada: reducción con el escalado del navegador, sin dependencias; formato JPEG.
12. **Lista de motivos.** Cerrada: se aprueba la lista de la sección 5.1, más `budget_exhausted`. Puede revisarse durante LV1.
13. **Qué cuenta como mecanismo.** Cerrada: cuenta como `present` un control con el que se puede dar o negar consentimiento, o gestionar cookies (botón o enlace «configurar cookies», «gestionar preferencias», «rechazar»). Un enlace solo a la política de privacidad no cuenta. Un gestor existente pero no visible antes de la instalación cuenta como `present` «con aviso»; qué significa «con aviso»: 12.2 D.
14. **Hash.** Cerrada: SHA-256 para `promptHash` e `imageHash`.
15. **Política del proveedor.** Cerrada: no es condición para el tráfico real; se revisa después.
16. **Severidad frente a tope.** Cerrada por el abogado (dictamen #10, sustituye a la decisión previa): el tope 39 es tope propio de `grave`. No la toma Luna.
17. **Especificación de ausencia de aviso.** Hecha: [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) incorpora el dictamen #10 (R3-R6, §5), registrado como «decidido por el abogado, sustituye a la decisión previa».
18. **Transferencia de capturas.** Cerrada: se activa en producción y se revisa después. El abogado puede revisar el envío de capturas sin bloquear la activación.

### 12.2 Preguntas abiertas

Cada una se formula al desarrollador una a una antes de la tarea que bloquea. No se resuelven por inferencia.

- **A. Cuantía del coste (pregunta 4). Decidida 2026-12-21, aprobada tal cual:** sin tope en euros; se mide el coste real las primeras semanas. ¿Cuál es el coste máximo mensual y por análisis aceptado? Bloquea la validación de coste medido antes de tráfico real. Con reintento, cada análisis puede facturar hasta cuatro llamadas.
- **B. Tope del cuerpo de la petición. Decidida 2026-12-21, aprobada tal cual:** 1,5 MiB de JPEG en bruto (3×512 KiB); tope del cuerpo JSON con base64 de 2,5 MiB, rechazo antes de red. ¿Cuál es el tope en bytes del cuerpo con tres JPEG de hasta 512 KiB cada uno? Bloquea LV3. V1 fija 1 MiB.
- **C. Conteo del tope diario. Decidida 2026-12-21, aprobada tal cual:** el conteo no entra en LV3. Lo hace fuera del transporte la tarea que cablee el tope: cuenta un análisis al empezar la visión, y los reintentos no cuentan aparte. ¿Cuándo cuenta un análisis contra los 200 diarios: al iniciarse, al completarse, o solo si llega a alguna llamada al proveedor? ¿Los reintentos cuentan como análisis? Bloquea LV3.
- **D. «Present con aviso». Decidida 2026-12-21, aprobada tal cual:** `present` más una nota informativa que no cambia la nota. ¿Qué cambia en la salida o en el informe cuando un gestor existe pero no es visible antes de la instalación? Bloquea LV4 y LV6 para esa rama.
- **E. Quién cambia la bandera y el tope diario (pregunta 5). Decidida 2026-12-21, aprobada tal cual:** solo el desarrollador, por variable de entorno al desplegar. ¿Quién puede cambiar la bandera y el tope por entorno: solo el desarrollador? Bloquea LV7.
- **F. Validación previa a producción. Decidida 2026-12-21, aprobada tal cual:** sin validación previa con coste en laboratorio; el coste se mide en producción. Dado que la activación en producción está decidida, ¿se mantiene la exigencia de validar la llamada real en laboratorio con coste medido antes de activar (sección 11)? Bloquea la activación, no el código.

## 13. Decisiones registradas

- Reutilizar el transporte Responses de V1: `gpt-6-luna`, `store: false`, sin herramientas, sin estado de conversación (Q1).
- Tres capturas por carga, dos cargas independientes, escritorio 1350×940 únicamente (Q2, Q3).
- Solo la captura reducida, sin metadatos, sin DOM, textos ni nombres de cookies, sin desenfoque (Q4).
- Retención según la sección 8 (30 días por defecto; régimen de hallazgo publicado tras la decisión de 2026-12-21).
- Luna solo cuando el detector no cierra el consentimiento; sin Luna si se aplica el rechazo (Q6).
- Fallos: `model_unavailable`, `model_timeout`, `invalid_response`; reintento solo de `invalid_response` (P7; contradicción interna de la sección 7 y del criterio 5 resuelta a favor de P7); 20 s por llamada y 90 s por etapa; resultado `indeterminate` con solo la regla A (Q7).
- Línea pública de método y `criteriaVersion` y hash de prompt en el registro; el prompt no se publica (Q8).
- Decidido por el abogado, sustituye a la decisión previa (dictamen #10, 2026-12-21): la ausencia de aviso se acredita solo con mecanismo no visible tras comprobación visual y determinista; sin mecanismo visible acreditado el tope es 39; con visual indeterminado o contradictorio, solo la regla A (tope 50); severidad interna `grave`; tipificación LSSI 22.2 y 38.4.g; AEPD (art. 43.1); RGPD no automático.
- Decidido por el abogado, sustituye a la decisión previa (dictamen #10): el texto de la infracción y el descargo son los del dictamen §4; la cuantía de referencia es la máxima de la tipificación (30.000 €), presentada por separado de la regla A.

Decisiones del desarrollador del 2026-12-21 (cierran la sección 12):

- **Confianza (P1, decidido por el desarrollador 2026-12-21):** sin nivel de confianza; solo estado y motivo cerrado.
- **Agrupación (P2, decidido por el desarrollador 2026-12-21):** una llamada por carga con sus tres capturas ordenadas; 2 llamadas por análisis, hasta 4 con reintento.
- **Idioma (P3, decidido por el desarrollador 2026-12-21):** instrucciones en inglés; motivos e informe en español.
- **Tope diario (P4 y P5, decidido por el desarrollador 2026-12-21):** tope diario configurable por entorno, inicialmente 200 análisis visuales por día. Al superarlo, `indeterminate` con motivo `budget_exhausted`, añadido a la lista de motivos.
- **Bandera (P5, decidido por el desarrollador 2026-12-21):** `DS_PUBLIC_AUDIT_V2_BROWSER_LUNA_VISION_ENABLED`, apagada por defecto en código y `:-true` en `compose.production.yaml` («se queda el flag abierto»).
- **Criterios (P6, decidido por el desarrollador 2026-12-21):** `criteriaVersion` la valida el desarrollador.
- **Reintentos (P7, decidido por el desarrollador 2026-12-21):** `invalid_response` se reintenta una vez; `refusal` no se reintenta.
- **Prevalencia (P8, decidido por el desarrollador 2026-12-21):** `absent` solo si ambas cargas dan `absent`; un `present` válido prevalece aunque la otra carga falle; `absent` con fallo o `indeterminate` da `indeterminate`, con solo la regla A (tope 50).
- **Concurrencia (P9, decidido por el desarrollador 2026-12-21):** llamadas secuenciales dentro de 90 s.
- **Tamaños (P10, decidido por el desarrollador 2026-12-21):** JPEG de ancho 1024 px, ≤512 KiB; tope de respuesta 1024 tokens.
- **Reducción (P11, decidido por el desarrollador 2026-12-21):** escalado del navegador sin dependencias.
- **Motivos (P12, decidido por el desarrollador 2026-12-21):** lista de la sección 5.1 más `budget_exhausted`; revisable en LV1.
- **Mecanismo (P13, decidido por el desarrollador 2026-12-21):** cuenta como `present` un control para dar o negar consentimiento, o gestionar cookies (botón o enlace «configurar cookies», «gestionar preferencias», «rechazar»); un enlace solo a la política no cuenta; un gestor existente pero no visible antes de la instalación es `present` «con aviso» (alcance pendiente, 12.2 D).
- **Hash (P14, decidido por el desarrollador 2026-12-21):** SHA-256.
- **Política del proveedor (P15, decidido por el desarrollador 2026-12-21):** se activa en producción y se revisa después; no bloquea.
- **Severidad (P16, decidido por el abogado, dictamen #10, sustituye a la decisión previa):** el tope 39 es tope propio de `grave`.
- **Spec de ausencia de aviso (P17, hecho):** actualizada con el dictamen #10.
- **Transferencia (P18, decidido por el desarrollador 2026-12-21):** se activa en producción y se revisa después; el abogado puede revisar el envío de capturas sin bloquear la activación.

## 13b. Decisiones de cierre de 12.2 (2026-12-21)

- A-F cerradas tal cual (sección 12.2). Tope del cuerpo JSON de 2,5 MiB (B). Conteo diario fuera de LV3, al empezar la visión (C). `present` con aviso = `present` más nota informativa sin cambio de nota (D). Bandera y tope por variable de entorno, solo el desarrollador (E). Sin validación previa con coste en laboratorio (F).

## 14. Dictamen #13 — decidido por el abogado, sustituye a la decisión previa (dictamen #13, 2026-12-21)

Resoluciones del dictamen n.º 13 que afectan a Luna, a la conservación de evidencias (LV5) y al tratamiento de capturas. Dictamen completo: [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md), secciones 2, 3, 7 y 10.

### 14.1 Vocabulario de controles y criterio de mecanismo

- Luna clasifica el control por función, contexto y significado, no solo por su texto. Aceptaciones admitidas: «Aceptar», «Aceptar todo», «Aceptar y continuar», «I accept», «Accept all», «Allow all», «Permitir todas», «Consentir». «De acuerdo» y «OK» son ambiguos: Luna examina la información asociada al control y, si no resuelve la ambigüedad, devuelve `indeterminate`.
- Luna no pulsa controles ambiguos para comprobar su efecto.
- Un enlace solo a la política no cuenta como control de configuración. «Ajustes» de un elemento ajeno a cookies no cuenta.
- Decidido por el abogado, sustituye a la decisión previa (P13): cuenta como mecanismo presente un control visible de selección y confirmación de preferencias (`save_preferences`), aunque no contenga literalmente «Aceptar», «Rechazar» ni «Configurar».

### 14.2 Hashes y original

- Decidido por el abogado, sustituye a la decisión previa (P14, complemento): se registran `originalHash` (SHA-256 del fragmento original, calculado durante el procesamiento) y `redactedHash` (SHA-256 del fragmento enmascarado).
- El original no se conserva de forma permanente. Solo se conserva en casos excepcionales, justificados y con acceso restringido.
- Un hash no es información anónima ni demuestra por sí solo la correspondencia exacta con el fragmento transformado. La evidencia enmascarada no se presenta como copia íntegra del original.

### 14.3 Conservación cuando hay reclamación (conflicto)

Decidido por el abogado, sustituye a la decisión previa: LV5 devolvía `null` mientras hubiera una reclamación. Ahora la evidencia afectada pasa al estado `legal_hold`:

- Suspende la eliminación ordinaria mientras subsista la necesidad probatoria.
- No se levanta automáticamente por el paso del plazo ordinario ni por el cierre de una incidencia en el sistema.
- Se revisa periódicamente (por ejemplo, cada seis meses).
- Fecha de eliminación: la posterior entre el vencimiento ordinario y el vencimiento de la conservación excepcional justificada.
- Cómputo de plazos de fecha a fecha. Si el mes de vencimiento no tiene el día equivalente, se usa su último día (p. ej., 31/01/2027 + 1 mes = 28/02/2027). Zona horaria documentada y coherente.
- Plazos internos de referencia: evidencia sin hallazgo, 30 días; candidato publicado, mientras esté publicado y 12 meses más; incumplimiento acreditado publicado, mientras esté publicado y 36 meses más. **Sustituido (dictámenes n.º 34 A1 y LH1 6.c, decidido por el abogado):** la evidencia publicada, candidata o acreditada, se conserva 90 días desde la publicación; no hay plazos de 12 ni 36 meses. Ver [`legal-dictamen-lh1.md`](legal-dictamen-lh1.md).

### 14.4 Enmascarado de fragmentos (conflicto)

Decidido por el abogado, sustituye a la decisión previa: el enmascarado no se limita a correos y teléfonos. Secuencia: original → `originalHash` → enmascarado documentado → `redactedHash` → conservación minimizada (fragmento enmascarado, hashes y metadatos de transformación, con versión del enmascarador y fecha).

- Textos de sustitución, entre corchetes (decidido por el abogado, sustituye a la decisión previa; dictamen #14, 4.a; tabla en la spec de política de cookies, 17.5): `[CORREO ENMASCARADO]`, `[TELÉFONO ENMASCARADO]` y, para números ambiguos sin contexto suficiente, `[DATO NUMÉRICO ENMASCARADO]`. Las etiquetas sin corchetes de esta sección quedan sin efecto. Implementadas en LV5c (`public-audit-luna-evidence-labels-v1.ts`, con las ocho etiquetas de la tabla 4.a del dictamen #14; la regla de nueve cifras está en la sección 8.1).
- Excepciones que no se enmascaran: referencias normativas, duraciones, identificadores técnicos de cookies y valores imprescindibles para interpretar la evidencia.
- Si el enmascarado elimina información necesaria para acreditar el hallazgo, la evidencia se considera insuficiente, salvo conservación excepcional del original con acceso restringido y justificación específica.
- Los datos personales de terceros (nombres, fotografías, direcciones, identificadores, datos de formularios, datos de menores y categorías especiales) se enmascaran o se evitan según la tabla 7.a del dictamen y la sección 15.6 de la spec de política.

### 14.5 Funcionalidades desactivadas hasta cumplir la sección 10 del dictamen (conflicto)

Decidido por el abogado, sustituye a la decisión previa: las decisiones «se activa en producción y se revisa después» (P15 y P18) quedan sin efecto. Las siguientes funcionalidades permanecen **desactivadas** hasta cumplir las condiciones de la sección 10 del dictamen:

1. Envío a Luna de capturas que puedan contener datos personales (transporte de visión, P18).
2. Uso de Luna para verificar la regla de ausencia de aviso (`absent`) mientras dependa del envío de capturas con datos personales.
3. Conservación de capturas originales en LV5 o en el proveedor de IA, salvo excepción justificada con acceso restringido.
4. Activación en producción de Luna sin evaluación contractual del proveedor. La política del proveedor (P15) ya no «no bloquea»: su activación queda condicionada a esa evaluación.
5. Publicación de capturas originales.

Siguen permitidos: el detector determinista local y el envío de regiones minimizadas sin datos personales. **Decidido por el abogado, sustituye a la decisión previa (dictamen #14, 6.d):** el envío de capturas completas deja de estar permitido por defecto; queda desactivado hasta la excepción de la sección 15.1. Las capturas con datos personales innecesarios no se envían (desaconsejado).

### 14.6 Pendientes no decididos

- Base jurídica propia de DesarrolloSeguro para los tratamientos de datos personales de terceros.
- Evaluación contractual del proveedor de IA (condición jurídica, conservación, subencargados, transferencias internacionales).
- Evaluación de impacto (art. 35 RGPD), cuando proceda.
- Estado final de las funcionalidades de la lista 14.5 tras cumplir la sección 10.

## 15. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 que afectan a la activación de Luna, a sus garantías y a la conservación de evidencias (`legal_hold`). Dictamen completo: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), secciones 6 y 7. Consulta de origen: [`legal-consulta-10-texts-catalog-luna.md`](legal-consulta-10-texts-catalog-luna.md).

**Lectura general.** La desactivación del almacenamiento por el proveedor, la ausencia de herramientas externas y la prohibición de redirecciones son medidas favorables, pero no sustituyen las obligaciones del RGPD. Hay que distinguir el tratamiento local de las capturas de su comunicación posterior al proveedor de IA. La activación de Luna queda condicionada a lo siguiente.

### 15.1 Modalidad de activación: regiones minimizadas (dictamen §6.d)

- **Modalidad ordinaria:** envío exclusivo de regiones necesarias, recortadas y minimizadas en local. Es la única modalidad que se activa inicialmente.
- **Captura completa:** bloqueada por defecto. Decidido por el abogado, sustituye a la decisión previa de la sección 14.5 (captura completa sin datos personales admisible). Solo se admite el envío excepcional de captura completa minimizada y justificada cuando exista un procedimiento de minimización fiable y una justificación específica de necesidad. Si no existe ese procedimiento, la modalidad permanece desactivada sin impedir el uso de Luna sobre regiones acotadas.
- **Procedimiento aprobado:** comprobaciones deterministas locales (DOM, árbol de accesibilidad y geometría) → identificación de regiones relevantes (avisos, diálogos, controles y textos asociados) → recorte y minimización local → región apta: enviar a Luna; región no apta: enmascarar o no enviar.
- **No se implementa un detector universal** de rostros, nombres, formularios o datos personales. La obligación consiste en limitar los datos tratados a lo necesario y aplicar medidas proporcionadas al riesgo.

| Tipo de región | Requisito mínimo |
|---|---|
| Región del aviso sin datos personales | Envío admisible |
| Región con correo o teléfono personal | Enmascarado previo si no resulta necesario |
| Región con nombres personales innecesarios | Enmascarado previo |
| Región con fotografías o rostros innecesarios | Exclusión o enmascarado |
| Región con campos de formularios cumplimentados | Exclusión o enmascarado |
| Región con datos de menores | Evitar el envío ordinario |
| Región con categorías especiales de datos | Evitar el envío ordinario |
| Captura completa | Justificación específica de necesidad y medidas de minimización adecuadas (excepción de 15.1) |

**Ausencia de aviso.** Cuando no se localiza ningún aviso puede no existir una región que remitir; eso no autoriza el envío de la captura completa. Orden de comprobación:

| Prioridad | Técnica |
|---|---|
| 1 | Inspección determinista del DOM y del árbol de accesibilidad |
| 2 | Identificación local de elementos superpuestos, diálogos y regiones fijas |
| 3 | Reconocimiento visual local, cuando esté disponible |
| 4 | Envío de regiones candidatas previamente minimizadas |
| 5 | Envío excepcional de captura completa minimizada y justificada (15.1) |
| 6 | Resultado indeterminado si no puede realizarse una comprobación suficiente |

La ausencia de regiones candidatas no es prueba autónoma de que no exista un mecanismo de consentimiento. Este punto se aplica también a la regla de ausencia de aviso (spec de ausencia de aviso, sección 10).

### 15.2 Condiciones de activación en producción (dictamen §6, lista de diez)

Luna no se activa en producción hasta que se cumplan las diez condiciones:

1. Evaluación documentada del interés legítimo y de las bases jurídicas aplicables (15.3).
2. Evaluación de riesgos y decisión motivada sobre la necesidad de EIPD (15.5).
3. Acuerdo de tratamiento de datos aplicable al servicio y endpoint concretos, o acreditación de un flujo exclusivamente anónimo (15.4).
4. Verificación de retención, entrenamiento, subencargados y ubicación del procesamiento (15.4).
5. Envío ordinario limitado a regiones necesarias y minimizadas (15.1).
6. Bloqueo de capturas completas cuando no puedan minimizarse adecuadamente (15.1).
7. Validación estructurada de las respuestas de Luna mediante reglas deterministas.
8. Resultado indeterminado ante evidencias insuficientes.
9. Documentación del flujo de datos, controles de acceso y conservación.
10. Información de privacidad actualizada y registro de actividades cuando resulte exigible.

**Resolución.** Es jurídicamente viable activar Luna inicialmente en la modalidad restringida de regiones minimizadas, una vez cumplidas las condiciones. No se autoriza inicialmente el envío indiscriminado de capturas completas.

### 15.3 Base jurídica y evaluación de interés legítimo (dictamen §6.a)

- **Base jurídica.** Para la captación incidental de datos de terceros, interés legítimo del art. 6.1.f RGPD, previa evaluación documentada. Para los datos del cliente necesarios para ejecutar el servicio contratado, art. 6.1.b cuando el interesado sea parte del contrato. Para conservar evidencias frente a reclamaciones, art. 6.1.f. Para obligaciones legales concretas, art. 6.1.c. Las categorías especiales requieren además una excepción del art. 9.2 RGPD.
- La autorización del titular del dominio fundamenta la relación con él, pero no autoriza a tratar datos de terceros.
- **Plantilla de evaluación (documento interno, tarea derivada).** Campos obligatorios: finalidad (reconocimiento de controles y elementos informativos de la auditoría); interés legítimo (prestación del servicio y acreditación de resultados); necesidad (por qué las comprobaciones deterministas no bastan en ciertos casos); alternativas (DOM, árbol de accesibilidad, extracción textual y recortes locales); datos potencialmente tratados (información visible incidentalmente); personas afectadas (titulares, empleados, usuarios y otros terceros); riesgos (captación innecesaria, comunicación externa, conservación y errores de reconocimiento); garantías (minimización, enmascarado, acceso restringido y limitación de conservación); ponderación; conclusión (autorizado, condicionado o rechazado).
- La evaluación debe examinar las obligaciones de información de los arts. 13 y 14 RGPD, incluida la posible aplicación justificada del art. 14.5. No se exige recabar el consentimiento individual de quienes aparezcan incidentalmente cuando exista otra base jurídica válida.

### 15.4 Evaluación contractual del proveedor de IA (dictamen §6.b)

Cuando el proveedor actúa como encargado, las condiciones públicas ordinarias no bastan: el art. 28.3 RGPD exige contrato u otro instrumento jurídico vinculante. Un acuerdo de tratamiento electrónico incorporado válidamente a las condiciones del servicio puede satisfacerlo.

Requisitos contractuales mínimos (todos obligatorios): identificación de la entidad jurídica prestadora; condición de encargado o responsable; acuerdo de tratamiento conforme al art. 28 cuando actúe como encargado; tratamiento según instrucciones documentadas; confidencialidad; medidas de seguridad; regulación de subencargados; asistencia en el ejercicio de derechos; asistencia ante incidentes; eliminación o devolución de datos; información sobre transferencias internacionales; posibilidad de acreditar el cumplimiento. Fundamento: arts. 28, 29, 32 y 44 a 49 RGPD.

| Medida actual | Valoración |
|---|---|
| Almacenamiento desactivado | Favorable, sujeto a verificación contractual |
| Herramientas externas desactivadas | Favorable |
| Redirecciones prohibidas | Favorable |
| Ausencia de navegación autónoma del modelo | Favorable |
| Ausencia de reutilización para entrenamiento | Debe verificarse |
| Retención por motivos de seguridad o prevención de abusos | Debe verificarse |
| Ubicación del procesamiento | Debe verificarse |
| Acceso remoto desde terceros países | Debe verificarse |
| Acuerdo de tratamiento de datos | Pendiente de comprobación |

- Una opción de almacenamiento desactivado no acredita la ausencia de retención operativa, registro de seguridad o acceso del proveedor.
- DesarrolloSeguro ha fijado como criterio propio el uso de infraestructura y servicios dentro del EEE. Debe comprobarse que el proveedor lo satisface. La existencia de mecanismos de transferencia internacional válidos no convierte en compatibles con esa política los tratamientos fuera del EEE.
- Excepción: si se garantiza que la información remitida no contiene datos personales ni permite razonablemente identificar a personas físicas, el art. 28 no es exigible respecto de ese flujo. El tratamiento local previo de las capturas originales sigue sujeto al RGPD.
- Resolución: antes de activar Luna debe verificarse el acuerdo aplicable al servicio y endpoint concretos, salvo que se acredite que el flujo remitido es exclusivamente anónimo.

### 15.5 Evaluación de impacto (dictamen §6.c)

No es automáticamente obligatoria por el uso de IA, pero sí se exige una evaluación previa documentada del riesgo que determine si procede la EIPD (art. 35 RGPD; criterios de la AEPD), con fundamentación de la decisión. Esa evaluación es la plantilla de tarea derivada de la sección 17.8 de la spec de política de cookies.

| Escenario | Dictamen |
|---|---|
| Envío exclusivo de regiones sin datos personales | No se exige EIPD por ese envío; se evalúa el tratamiento local previo |
| Captación incidental limitada y minimizada, sin alto riesgo probable | Puede bastar una evaluación documentada de riesgos y necesidad de EIPD |
| Capturas completas remitidas sistemáticamente con datos personales | Evaluación reforzada; puede resultar obligatoria la EIPD |
| Tratamiento a gran escala de categorías especiales | EIPD obligatoria (art. 35.3.b) |
| Alto riesgo probable | EIPD obligatoria |
| Alto riesgo residual no mitigable suficientemente | Consulta previa a la autoridad de control (art. 36) |

Factores de riesgo a valorar: uso de IA; auditorías automatizadas de múltiples dominios (según escala y alcance); captación incidental de datos personales; tratamiento sistemático de datos de personas; captación de datos de menores o de categorías especiales (riesgo elevado); comunicación a un proveedor externo; elaboración de perfiles o decisiones automatizadas sobre personas físicas (pueden determinar la necesidad de EIPD). Factores favorables: evaluación de sitios web y no de personas; minimización local previa; envío exclusivo de regiones necesarias; conservación limitada.

Para una conclusión definitiva faltan el volumen previsto de auditorías, el número y naturaleza de las capturas, los tipos de sitios admitidos y el flujo exacto remitido al proveedor.

### 15.6 Enmascarado de capturas

Las etiquetas entre corchetes y la regla de nueve cifras están en la spec de política de cookies, sección 17.5. Las capturas se enmascaran antes de cualquier envío a Luna y antes de conservarse; el enmascarado es opaco e irreversible.

### 15.7 Conservación excepcional: `legal_hold` (dictamen §7)

Concreta lo previsto en la sección 14.3. Decidido por el abogado, sustituye a la decisión previa de la sección 14.3 en lo referente a quién puede levantar el estado: no hace falta un abogado externo; el levantamiento es una decisión interna documentada por una persona expresamente autorizada.

- **Quién decide.** Responsable de DesarrolloSeguro o persona delegada, que autoriza el levantamiento. El responsable técnico lo ejecuta. El asesor jurídico valora controversias y procedimientos complejos. El delegado de protección de datos, si existe, asesora y supervisa sin sustituir la decisión del responsable. El proceso automatizado ejecuta la eliminación una vez autorizada y vencidos los plazos. En una organización pequeña una misma persona puede asumir varias funciones si queda documentada su capacidad.
- **Registro mínimo del levantamiento:** identificador de la reclamación; evidencias afectadas; motivo de la conservación excepcional; estado de la reclamación; motivo del levantamiento; plazo ordinario restante; persona autorizante; fecha y hora; resultado (mantener, levantar o revisar posteriormente).
- Con procedimiento judicial o administrativo pendiente, obligación específica de conservación o controversia relevante, se recomienda revisión jurídica antes de levantar.
- El levantamiento no implica eliminación inmediata: se comprueba si sigue vigente el plazo ordinario.
- **Revisión semestral.** Anotación electrónica trazable; no se exige firma cualificada ni manuscrita. Registro mínimo: identificador del `legal_hold`; fecha y hora de la revisión; persona revisora; estado de la reclamación; justificación de la conservación restante; decisión adoptada; fecha de la próxima revisión si continúa activo. Se recomiendan registros protegidos frente a modificaciones no autorizadas y un historial de decisiones. La periodicidad semestral es un criterio interno; caben revisiones anticipadas por cambios relevantes. Fundamento: arts. 5.1.e, 5.2, 17.3.e, 24 y 32 RGPD.
- Cómputo de plazos de fecha a fecha, como en 14.3.

### 15.8 Pendientes no decididos

- Base jurídica propia para los tratamientos de datos de terceros (15.3).
- Acuerdo contractual aplicable al proveedor, retención, entrenamiento, subencargados y ubicación del procesamiento (15.4).
- Volumen previsto de auditorías y flujos de capturas, necesarios para resolver la exigibilidad de la EIPD (15.5).
- Estado final de las funcionalidades de 14.5 tras cumplir las condiciones de 15.2.
- Tareas derivadas LV5c (enmascarado y `legal_hold`) y regiones minimizadas: sección 17.8 de la spec de política de cookies.

## 16. Dictamen #15 (dictamen n.º 15, 2026-12-22)

Fuentes: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md) (apartado A.3) y el anexo de la sección 8.3. Adapta la sección 15 al piloto sin posponer las obligaciones previas al tratamiento.

### 16.1 Principio

El carácter de piloto (`noindex`, sin usuarios reales, dominios autorizados, volumen reducido, sin explotación comercial) reduce escala y riesgo, pero **no excluye el RGPD**: una página puede contener datos de empleados, profesionales, clientes u otros terceros, y `noindex` no es control de acceso. Las obligaciones previas al tratamiento se cumplen **antes** del primer tratamiento, aunque su extensión sea proporcionada.

### 16.2 Modalidades del piloto

| Modalidad | Descripción | Condición |
|---|---|---|
| A. Datos sintéticos | Páginas y capturas ficticias sin datos personales reales. | El RGPD no se aplica a esos datos. Puede empezar mientras se completa la evaluación contractual. |
| B. Regiones efectivamente anónimas | Auditorías reales con envío exclusivo de regiones sin información personal identificable. | Evaluar el tratamiento local previo de las capturas originales; medidas para que una región «anónima» no contenga datos personales por inadvertencia. |
| C. Capturas con datos personales | Envío al proveedor de IA de capturas con personas identificadas o identificables. | Requiere cumplir antes las obligaciones aplicables del RGPD. **No activada** hasta cumplirlas. |

Recomendación del abogado: comenzar con A y B.

### 16.3 Evaluación de interés legítimo previa al primer tratamiento

- Debe realizarse **antes del primer tratamiento** de datos personales amparado en esa base. No es admisible iniciar el tratamiento y documentar la legitimación después.
- En un piloto limitado puede ser breve y proporcionada, como documento interno con finalidad, necesidad, riesgos, alternativas, garantías y resultado de la ponderación (plantilla de la sección 15.3).

### 16.4 Condiciones del piloto

| Condición (dictamen n.º 14, lista de diez) | Exigencia durante el piloto |
|---|---|
| Base jurídica y evaluación de interés legítimo | Previa al tratamiento, cuando corresponda |
| Evaluación de riesgos | Previa, proporcionada al piloto |
| Evaluación de impacto completa | Solo si resulta legalmente exigible |
| Acuerdo de encargado del tratamiento | Previo, si el proveedor trata datos personales por cuenta de DesarrolloSeguro |
| Verificación de retención, entrenamiento y subencargados | Previa, cuando resulte aplicable |
| Minimización de las regiones enviadas | Desde el primer análisis |
| Bloqueo de capturas completas no minimizadas | Desde el primer análisis |
| Validación determinista de resultados | Desde el primer uso con efectos sobre el informe |
| Estado indeterminado ante evidencias insuficientes | Desde el primer uso con efectos sobre el informe |
| Documentación de flujos, conservación y transparencia | Previa y proporcionada al tratamiento |

La tabla adapta la lista de 15.2 solo en cuanto al alcance del piloto; las condiciones de producción no cambian.

### 16.5 Criterios de aceptación

- Ninguna modalidad B ni C envía una región antes de que existan el enmascarado de 8.3 y el bloqueo de capturas no minimizadas.
- La modalidad C no se activa sin la evaluación de interés legítimo y el acuerdo de encargado firmados.
- Las modalidades A y B tienen pruebas de extremo a extremo (entrada, envío minimizado, resultado final).

### 16.6 Pendientes

- Evaluación contractual efectiva del proveedor de IA (condiciones reales de retención, entrenamiento y subencargados).
- Evaluación de impacto: solo si el volumen previsto la hace exigible (15.5).

## 17. Dictamen 17 (2026-12-22): requisitos previos a la activación de Luna

Fuente: [`legal-dictamen-17-regimen-sancionador-consolidacion-luna.md`](legal-dictamen-17-regimen-sancionador-consolidacion-luna.md), apartados 3.1 a 3.5. Decidido por el abogado. No sustituye ninguna decisión del desarrollador. Luna sigue fuera del MVP y desactivada.

### 17.1 Requisito interno de despliegue (3.5)

> La funcionalidad de análisis visual mediante inteligencia artificial permanecerá desactivada hasta que se hayan identificado y documentado las bases jurídicas aplicables, completado las evaluaciones previas correspondientes, verificado las garantías del proveedor y validado las medidas de minimización, enmascarado y seguridad del tratamiento. Este requisito será aplicable desde el primer tratamiento efectivo de datos personales asociado a dicha funcionalidad, incluidos los realizados en entornos de prueba o piloto.

### 17.2 Condiciones de activación (3.3)

| Requisito | Momento exigido |
|---|---|
| Determinación de la base jurídica | Antes del primer tratamiento |
| Evaluación de interés legítimo, si se invoca esa base | Antes del primer tratamiento |
| Evaluación de necesidad de EIPD | Antes del primer tratamiento |
| EIPD, cuando corresponda | Antes del primer tratamiento |
| Evaluación contractual del proveedor | Antes de enviar datos |
| Contrato de encargado, cuando corresponda | Antes de enviar datos |
| Evaluación de transferencias internacionales | Antes de realizarlas |
| Minimización y enmascarado local previo | Antes de enviar datos |
| Política de conservación y eliminación | Antes del primer tratamiento |
| Validación de las salvaguardas técnicas | Antes de la activación |

Base normativa: arts. 5, 6, 24, 25, 28, 32, 35, 36 y 44 a 49 RGPD, según corresponda. La tabla complementa las secciones 10, 15 y 16 de esta spec; no las sustituye.

### 17.3 Pruebas durante el desarrollo (3.4)

Mientras Luna esté fuera del MVP, las pruebas solo pueden usar capturas sintéticas, páginas de prueba sin datos personales, capturas efectivamente anonimizadas o mocks de respuestas del proveedor. Si una prueba empieza a tratar datos personales, aunque sea en entorno privado, piloto o `noindex`, las obligaciones de esta sección y de la 17.2 se aplican desde ese momento. Las obligaciones ya vigentes del motor determinista no se aplazan.
