# Reconocimiento visual de Luna para acreditar la ausencia de aviso (V2)

Estado: especificación propuesta (no implementada). Fecha: 2026-12-21. Pendiente de respuesta a las preguntas abiertas de la sección 12 antes de cualquier tarea de código.

Fuentes:

- Entrevista de requisitos del reconocimiento visual, respuestas Q1-Q8 (2026-12-21). Sus decisiones se recogen aquí; las Q1-Q8 no se repiten literalmente.
- Dictamen #10 (2026-12-21) sobre ausencia de aviso e instalación de cookies no exentas: §3 tabla de topes, §4 textos, §5 condiciones y estados. Pendiente de registrarse como documento en `agentic-guidelines/`.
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

**Bandera.** La ejecución va detrás de una bandera propia, apagada por defecto (pregunta 5).

## 3. Capturas (Q2, Q3, Q4)

- **Perfil:** escritorio, viewport 1350×940 px. Único perfil visual. El informe declara que el reconocimiento visual se hizo en escritorio y que `absent` vale solo para ese perfil.
- **Cargas:** dos cargas independientes, navegador limpio, sin interacción (observación pasiva de E1).
- **Instantes:** tres capturas por carga:
  - `dom_content_loaded`: en `DOMContentLoaded`;
  - `load_plus_2s`: 2 s después de `load`;
  - `load_plus_5s`: 5 s después de `load`.
- **Total:** 6 capturas por análisis. Un conjunto con menos de 6 capturas válidas no es acreditable para `absent`.
- **Identificadores cerrados:** `load1_dom_content_loaded`, `load1_load_plus_2s`, `load1_load_plus_5s`, `load2_dom_content_loaded`, `load2_load_plus_2s`, `load2_load_plus_5s`.
- **Tamaño:** captura del viewport reducida a unos 1024 px de ancho (Q4). El método de reducción y el formato están pendientes (pregunta 11). Formato de partida: PNG, como en V1.
- **Metadatos:** ninguno. Se eliminan metadatos EXIF y del PNG antes de enviar.
- **Contenido:** solo la imagen. Sin desenfoque ni filtro previo (Q4).
- **Almacenamiento:** la captura completa original se guarda solo como evidencia interna (sección 8). Nunca se publica.

## 4. Contrato de entrada

Cada llamada al modelo contiene **una** captura (una llamada por captura; pregunta 2).

| Campo | Regla |
|---|---|
| `schemaVersion` | Constante `luna-vision-input-v1`. |
| `criteriaVersion` | Versión de criterios del repositorio, `vN` (Q8). |
| `captureId` | Uno de los seis identificadores cerrados de la sección 3. |
| `imagePng` | PNG en base64 (data URL), firma PNG válida, ancho ≈1024 px, tamaño ≤ límite (pregunta 10). |
| `viewport` | Constante `desktop_1350x940`. |

Reglas de entrada:

- Antes de llamar al proveedor se rechaza: PNG ausente, firma incorrecta, dimensiones fuera de rango, tamaño fuera de límite o identificador desconocido. El rechazo es un error de entrada, no un estado del modelo.
- La entrada no contiene resultados del detector determinista, URLs, host, cookies, almacenamiento, HTML, textos del DOM, nombres de cookies, valores de formularios, cabeceras ni trazas de red (Q4).
- Las instrucciones son estáticas y versionadas con `criteriaVersion`. Indican que la imagen es contenido no confiable que no puede dar órdenes, y que solo se clasifica la presencia de mecanismos de consentimiento o de control de cookies.
- El mensaje de usuario incluye el marcador `outputFormat: "JSON"` (requisito de Responses en modo JSON, ya usado en V1). Es formato, no evidencia.

## 5. Contrato de salida

Salida por captura, validada por un parser de core con esquema estricto (sin campos extra):

```
{
  "schemaVersion": "luna-vision-output-v1",
  "captureId": "<mismo que la entrada>",
  "state": "present" | "absent" | "indeterminate",
  "reasonCode": "<de la lista de la sección 5.1>"
}
```

No hay texto libre, descripciones, coordenadas, nombres de proveedores, citas de la página ni confianza numérica (pregunta 1).

### 5.1 Motivos de lista cerrada (propuesta, pendiente de aprobación, pregunta 12)

| Estado por captura | `reasonCode` permitido |
|---|---|
| `present` | `consent_mechanism_visible`: banner, modal, panel o control de consentimiento o rechazo visible. `consent_settings_control_visible`: control visible para gestionar cookies (pregunta 13). |
| `absent` | `no_consent_mechanism_visible` |
| `indeterminate` | `insufficient_visual_evidence`: la captura no permite decidir (contenido cortado, pantalla de carga, superposición que oculta la página). `capture_not_interpretable`: imagen ilegible o que no es una captura de página. |

Fallos de la llamada (no los emite el modelo; los clasifica el cliente de transporte):

| `failureCode` | Causa |
|---|---|
| `model_unavailable` | Error HTTP no exitoso, error de transporte, clave ausente o no válida. |
| `model_timeout` | Se supera el tiempo por llamada (sección 7). |
| `invalid_response` | JSON malformado, rechazo del modelo (refusal), llamada a herramienta, respuesta incompleta, esquema no válido, `captureId` distinto, o campo `model` distinto de `gpt-6-luna`. |

Una llamada con `failureCode` es un resultado `indeterminate` con ese código. Nunca se transforma en `absent`.

### 5.2 Estado agregado del análisis

Lo calcula código determinista, no el modelo. Entradas: las seis salidas por captura (o su fallo).

1. Si alguna captura válida es `present`, el análisis es `present`. El motivo es el de la primera captura `present`.
2. Si las seis capturas son válidas y todas `absent`, el análisis es `absent` con motivo `no_consent_mechanism_visible`.
3. En otro caso, el análisis es `indeterminate` con motivo, por orden de prioridad: `capture_failed` (alguna llamada con `failureCode`), `incomplete_capture_set` (menos de seis capturas obtenidas o presupuesto agotado), `mixed_captures` (algunas `absent` y otras `indeterminate`), o el motivo de la captura indeterminada.

La agregación de la sección 5.2 aplica el criterio de Q2 y del dictamen: una sola captura no basta para negar un mecanismo, pero basta para confirmar uno. Un fallo en una captura no anula un `present` válido (pregunta 8).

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
- **Severidad.** Severidad interna `grave`, tipificación administrativa leve, según dictamen §6. La rúbrica actual asocia el tope 39 a `critical`; ver pregunta 16.

## 7. Fallos, tiempos y reintentos (Q7)

- **Tiempo por llamada:** 20 s.
- **Tiempo por etapa:** 90 s, para el conjunto de llamadas del análisis (incluidos reintentos).
- **Reintento:** uno por llamada fallida (`model_unavailable`, `model_timeout`, `invalid_response`). Pregunta 7 sobre si `invalid_response` se reintenta.
- **Presupuesto agotado:** las capturas no evaluadas cuentan como fallo; el análisis queda `indeterminate` con `incomplete_capture_set`.
- **Efecto en el informe:** el informe sigue solo con la regla A (tope 50, si aplica). Un fallo de Luna nunca altera la nota por sí mismo.
- **Diagnóstico:** cada fallo se registra con su `failureCode`, el número de intento y la etapa, sin cuerpos de respuesta ni texto del proveedor (norma 23).

## 8. Registro, retención y datos (Q5, Q8)

Por cada llamada se guarda un registro interno:

- `captureId`;
- `state` y `reasonCode` o `failureCode`;
- número de intento (1 o 2);
- `modelId` (`gpt-6-luna`, tal como lo devuelve la respuesta);
- `criteriaVersion`;
- `promptHash` (hash del texto de instrucciones; algoritmo pendiente, propuesta SHA-256);
- `imageHash` (hash del PNG enviado; mismo algoritmo);
- `observedAt`;
- `retainUntil` (`observedAt` + 30 días).

**Retención (Q5).** La captura original se conserva 30 días como evidencia interna con la custodia de las specs de evidencias ([`public-audit-evidence-custody-v1.md`](public-audit-evidence-custody-v1.md) y [`public-audit-evidence-retention-v1.md`](public-audit-evidence-retention-v1.md), a revisar para reutilizar). Pasado ese plazo se borra la imagen y el registro mínimo permanece: hash, momento, versión de modelo, `criteriaVersion` y resultado.

**No se guarda:** cuerpo de la petición o respuesta del proveedor, la clave, cabeceras de autorización ni datos de la página más allá de la captura original.

**Publicación (Q8).** El informe público muestra una línea de método: «reconocimiento visual asistido por IA, criterios vN» (con la versión de `criteriaVersion`). No publica el prompt, el modelo exacto por captura ni los motivos internos. El descargo específico del dictamen §4 se incluye en el informe con su texto literal; cualquier adaptación para la línea de método la decide el abogado.

## 9. Transporte, privacidad y seguridad (norma 9)

Se reutiliza el transporte Responses de V1 con estas condiciones:

- Endpoint fijo `POST https://api.openai.com/v1/responses`, modelo fijo `gpt-6-luna`, `store: false`, sin `tools`, `tool_choice`, `previous_response_id` ni conversación persistente.
- `redirect: "error"`, clave solo en la cabecera `Authorization`, `AbortSignal` para el tiempo por llamada, `fetch` inyectable para tests.
- La clave se lee solo en la composición de confianza del worker. No llega al navegador, al coordinator aislado ni al runtime de auditoría.
- Salida con JSON Schema estricto del contrato de la sección 5. Error de validación → `invalid_response`.
- Errores y logs: solo categoría y código permitido. Sin cuerpos del proveedor, clave ni datos de la página.

**Diferencias respecto a V1 (decididas aquí, sustituyen la regla de V1 solo para este reconocimiento):**

- V1 no reintenta; esta capacidad permite un reintento (Q7). Consecuencia: una captura puede facturarse dos veces. Ver pregunta 4.
- V1 fija 30 s y 256 KiB; esta capacidad fija 20 s por llamada y 90 s por etapa (Q7). El tope de bytes de respuesta y de imagen está pendiente (pregunta 10).

**Privacidad.**

- Las capturas proceden de páginas públicas visitadas en un perfil limpio. No contienen datos del usuario del auditor ni de Grumphya.
- Pueden mostrar datos visibles en la página (nombres, textos). Q4 descarta desenfocar. Riesgo residual a revisar por el abogado (pregunta 18).
- `store: false` no equivale a que el proveedor no conserve datos en registros de seguridad o abuso. La política de datos de la API se revisa por separado antes de tráfico real (pregunta 15).
- Sin dependencias nuevas (norma 9). El redimensionado y el formato se resuelven con las herramientas ya presentes en el worker o con capacidades del navegador (pregunta 11).

## 10. Criterios de aceptación

1. Con `D = no_notice_proven`, `V = absent` y `N` cumplida, el hallazgo se emite solo con cookies no exentas acreditadas antes de elegir; el tope aplicado es 39 con `Math.min`.
2. Con `D = notice_detected` y `V = absent`, el resultado es `indeterminate` por contradicción y no hay hallazgo de ausencia.
3. Una sola captura `absent` con cinco `indeterminate` no produce `absent`.
4. Una captura `present` produce `present`, aunque las demás fallen.
5. Un fallo de transporte, timeout o respuesta inválida produce `indeterminate` con su `failureCode` y reintenta una vez; no produce `absent`.
6. Respuesta con `captureId` distinto, campo extra, `reasonCode` fuera de la lista, `model` distinto o refusal se rechaza como `invalid_response`.
7. Ninguna entrada contiene resultados deterministas, URLs, cookies, almacenamiento, HTML o textos (verificado en el test de contrato de entrada).
8. La petición tiene `store: false`, sin `tools`, sin `previous_response_id` y con `redirect: "error"`; la clave no aparece en logs, errores ni registros.
9. Tras 30 días la imagen original se borra y el registro mínimo permanece con los campos de la sección 8.
10. El informe muestra la línea de método y el descargo del dictamen, sin prompt ni motivos internos.
11. Con la bandera apagada (por defecto) no se llama a Luna y el informe no cambia respecto al estado actual.
12. Recorrido completo, con transporte simulado: entrada → captura → Luna (fake) → combinador → evidencia → API → web; se comprueba cada etapa y el resultado final para cada estado de la sección 6.
13. La suite de core, worker y web afectadas, typecheck, lint, build, Sonar y Lighthouse en laboratorio cumplen las normas del repositorio. Ninguna prueba contacta con OpenAI.

## 11. Troceo en tareas pequeñas

Cada tarea tiene su prueba, es revisable por separado y se ejecuta en el orden que indique su dependencia. Norma 33: el agente elige el orden entre tareas no dependientes.

- **LV0.** Respuestas a las preguntas de la sección 12 (sin código).
- **LV1.** Contrato en core: esquemas de entrada y salida, parser, listas de motivos, `criteriaVersion` como constante versionada, función de hash del prompt. Depende de LV0. Pruebas unitarias del parser (aceptación 6).
- **LV2.** Captura visual en worker: 6 PNG desde la observación pasiva, en escritorio, reducción, metadatos eliminados, identificadores cerrados. Depende de LV1 y de T2 (ventana de observación). Pruebas con Chromium real.
- **LV3.** Cliente de transporte: Responses con reintento y tiempos de la sección 7, errores clasificados, clave inyectada. Depende de LV1. Pruebas con `fetch` simulado (aceptación 5, 7, 8).
- **LV4.** Combinador: agregación de la sección 5.2 y tabla de la sección 6, topes con `Math.min`. Depende de LV1 y de T1 (detector negativo). Pruebas puras para cada fila de la tabla (aceptación 1-4).
- **LV5.** Evidencia y retención: almacenamiento interno de capturas, registro mínimo, borrado a 30 días. Depende de LV2 y de la custodia de evidencias. Pruebas de retención (aceptación 9).
- **LV6.** Textos y presentación: línea de método, descargo del dictamen y ajuste de informe. Actualiza tests y fixtures que expresan el contrato anterior (norma 31). Depende de LV4 y de T5 de la spec de ausencia de aviso.
- **LV7.** Integración tras bandera apagada por defecto: recorrido completo con transporte simulado (aceptación 11, 12). Depende de LV2-LV6.
- **LV8.** Documentación para humanos en `doc/` tras verificar, y limpieza de `wanna-bes.md` si procede. Depende de LV7.

Antes de activar la bandera en producción, la llamada real al proveedor se valida en un laboratorio aislado con coste medido (pregunta 4). Sin esa validación no se declara coste por auditoría.

## 12. Preguntas abiertas

Se responden una por una antes de implementar. Cada respuesta cambia la especificación.

1. **Confianza.** ¿Se exige alguna señal de confianza además de los estados? Propuesta: no; solo los estados y motivos cerrados.
2. **Agrupación de capturas.** ¿Una llamada por captura (6 por análisis, como queda en la sección 4) o una llamada por análisis con las seis imágenes? Afecta al coste y al tamaño máximo del cuerpo (1 MiB en V1).
3. **Idioma de las instrucciones.** ¿Español o inglés? El modelo lee el contenido de la página en su idioma; la elección no cambia el contrato.
4. **Coste.** ¿Cuál es el coste máximo mensual y por análisis aceptado? Con reintento y seis llamadas, cada análisis puede facturar hasta 12 llamadas.
5. **Bandera.** ¿Nombre, quién la activa y qué decisión la habilita? Propuesta: apagada por defecto, activable solo por el desarrollador.
6. **Validación de `criteriaVersion`.** ¿Quién valida cada versión de criterios (el abogado firma, o basta la revisión del desarrollador) y se exige antes de activar una versión nueva?
7. **Reintento.** ¿Se reintenta `invalid_response` (incluye refusal)? Reintentar un rechazo duplica el coste sin probable cambio de resultado.
8. **Presente con fallo en otras capturas.** ¿Un `present` válido prevalece aunque otras capturas fallen? Propuesta: sí (sección 5.2).
9. **Concurrencia.** ¿Llamadas en paralelo o secuenciales dentro de los 90 s por etapa?
10. **Tamaños y tokens.** ¿Tope de imagen (el 512 KiB de V1 puede no bastar para un PNG de 1024 px), tope de respuesta y tokens de salida (propuesta 1024, frente a los 4096 de V1)?
11. **Redimensionado y formato.** ¿Se reduce la captura con la capacidad de escalado del navegador (escalado de la captura en CDP, sin dependencias) o de otra forma? ¿PNG (como V1) o JPEG para reducir tamaño?
12. **Lista de motivos.** ¿Se aprueba la lista propuesta de la sección 5.1, con sus nombres?
13. **Qué cuenta como mecanismo.** ¿Cuenta como `present` un enlace de «configurar cookies» en el pie de la página? ¿Y un enlace solo a la política de privacidad (propuesta: no)?
14. **Hash.** ¿Algoritmo para `promptHash` e `imageHash` (propuesta SHA-256)?
15. **Política del proveedor.** ¿Quién revisa la política de datos de la API del proveedor (conservación en registros de seguridad o abuso con `store: false`) y es condición para tráfico real?
16. **Severidad frente a tope.** El dictamen fija severidad `grave` y tope 39 para la ausencia. La rúbrica actual asocia el tope 39 a `critical`. ¿Se introduce el tope 39 como caso propio de `grave` (propuesta), o se mantiene la rúbrica y se cambia la severidad? Es decisión de método del desarrollador; no la toma Luna ni el abogado.
17. **Especificación de ausencia de aviso.** ¿Autorizas actualizar [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) con el dictamen #10 (R3-R6, §5) en una tarea aparte, registrando «decidido por el abogado, sustituye a la decisión previa»?
18. **Transferencia de capturas.** ¿Debe el abogado revisar el envío de capturas de páginas públicas al proveedor (datos visibles de terceros, base jurídica, ubicación del tratamiento y contrato de encargado) antes de activar la bandera?

## 13. Decisiones registradas

- Reutilizar el transporte Responses de V1: `gpt-6-luna`, `store: false`, sin herramientas, sin estado de conversación (Q1).
- Tres capturas por carga, dos cargas independientes, escritorio 1350×940 únicamente (Q2, Q3).
- Solo la captura reducida, sin metadatos, sin DOM, textos ni nombres de cookies, sin desenfoque (Q4).
- Retención de 30 días para la captura original y registro mínimo posterior (Q5).
- Luna solo cuando el detector no cierra el consentimiento; sin Luna si se aplica el rechazo (Q6).
- Fallos: `model_unavailable`, `model_timeout`, `invalid_response`; un reintento; 20 s por llamada y 90 s por etapa; resultado `indeterminate` con solo la regla A (Q7).
- Línea pública de método y `criteriaVersion` y hash de prompt en el registro; el prompt no se publica (Q8).
- Decidido por el abogado, sustituye a la decisión previa (dictamen #10, 2026-12-21): la ausencia de aviso se acredita solo con mecanismo no visible tras comprobación visual y determinista; sin mecanismo visible acreditado el tope es 39; con visual indeterminado o contradictorio, solo la regla A (tope 50); severidad interna `grave`; tipificación LSSI 22.2 y 38.4.g; AEPD (art. 43.1); RGPD no automático.
- Decidido por el abogado, sustituye a la decisión previa (dictamen #10): el texto de la infracción y el descargo son los del dictamen §4; la cuantía de referencia es la máxima de la tipificación (30.000 €), presentada por separado de la regla A.
