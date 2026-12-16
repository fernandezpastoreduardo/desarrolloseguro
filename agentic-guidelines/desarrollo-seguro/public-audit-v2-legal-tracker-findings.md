# Hallazgos legales de rastreadores antes de elegir (E4-3, motor V2)

Estado: regla A implementada en `apps/desarrollo-seguro/core/src`. Regla B bloqueada, pendiente de decisión del desarrollador.

Fuente transversal: [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md). Base de cookies: [`legal-cookie-audit.md`](legal-cookie-audit.md).

## Alcance

Convierte hechos de navegador medidos antes de cualquier elección (E4-1, filas `cookie` y `web_storage` de la fase `before_consent`, checkpoint `initial`) en hallazgos legales acreditados. Solo cubre la regla A. No cubre hallazgos técnicos, ni consentimiento posterior al rechazo, ni la interpretación del CMP.

## Regla A: `tracker_storage_before_choice_v1`

Código de hallazgo: `tracking_storage_before_choice`. Clasificación `legal`, fase `before_consent`, estado `accredited`, certeza `confirmed`, severidad `grave`.

Una fila de medición cualifica cuando cumple todo lo siguiente:

- Tipo `cookie` o `web_storage`.
- Fase `before_consent`, checkpoint `initial`, en cualquier rama (`reject` o `accept_withdraw`).
- `recognition` no nula, `origin: "curated"`, `providerId` no nulo y categoría `analytics`, `advertising`, `heatmap` o `social`.

Reglas de agrupación:

- Un hallazgo por `providerId`, ordenado por proveedor.
- Cita las filas del proveedor de todas las ramas donde aparecen antes de elegir. Basta una rama para acreditar el hallazgo; si aparece en ambas, se citan las dos.
- La condición de primera o tercera parte no exime: una cookie de primera parte reconocida como seguimiento también cualifica.

No cualifican: `origin: "seed"` (categoría sin clasificar), filas sin reconocimiento (cookies técnicas o exentas, que el catálogo no reconoce como seguimiento), filas de otra fase o checkpoint, y peticiones de terceros.

### Base legal

Desde `legal-cookie-audit.md`, fila «Instalar o acceder a cookies no exentas antes del consentimiento»:

- Precepto: LSSI art. 22.2. Fuente primaria `es-lssi` (`es-lssi-v1`, texto consolidado del BOE) en `public-audit-source-catalog-v2.ts`.
- Tipificación: art. 38.4.g, calificada como leve por el texto vigente.
- Multa: máximo legal de 30.000 € según art. 39. No hay mínimo legal en este precepto; el informe no muestra un mínimo.
- Competencia: AEPD, art. 43.1.
- Vía de actuación: de oficio o por denuncia (`ex_officio_or_complaint`). La denuncia no es requisito.
- La cuantía se muestra como máximo legal, no como multa impuesta.

La consecuencia publicada (`legalConsequences`) se construye en `public-audit-tracker-storage-legal-basis-v1.ts` y pasa el parser real de consecuencias legales.

## Regla B: `tracker_request_before_choice_v1` (bloqueada)

No se implementa. Motivo: ni `legal-evidence-and-sanctions.md` ni `legal-cookie-audit.md` definen un precepto para una petición a un tercero reconocido antes de elegir sin cookie propia. La tabla de cookies solo cubre peticiones posteriores al rechazo. Las menciones a RGPD arts. 5, 6, 7 y 25 y LOPDGDD son de evaluación condicional, sin supuesto ni sanción documentados para esta conducta.

Pregunta abierta: ¿una petición con parámetro identificador (`hasIdentifierParam`) a un proveedor reconocido, antes de elegir, debe ser un incumplimiento autónomo con base RGPD/LOPDGDD, o solo corroborar el hallazgo de la regla A?

## Validación causal

`validatePublicAuditCausalGroupV1` recalcula el hallazgo desde la medición. Acepta el grupo solo si:

- El hallazgo es legal, acreditado, confirmado, de fase `before_consent` y código `tracking_storage_before_choice`.
- Sus `evidenceRefs` coinciden exactamente con las filas de un proveedor que la medición acredita, y las del grupo también.
- Severidad, fuentes y base legal coinciden con el cálculo.
- Cada fila publicada es `cookie` o `web_storage`, con el mismo hostname y el mismo reconocimiento (origen, proveedor, categoría) que la medición.

## Criterios de aceptación

1. Una cookie curada de analítica antes de elegir produce un hallazgo legal por proveedor con su base `es-lssi`.
2. Filas de ambas ramas del mismo proveedor se citan en un único hallazgo.
3. Solo afecta a las categorías analytics, advertising, heatmap y social con origen curado. Seed, sin reconocimiento, otra fase, checkpoint distinto y peticiones no producen hallazgo.
4. El validador rechaza severidad alterada, referencias incompletas, reconocimiento o hostname publicado distintos, filas medidas ausentes y clasificación no legal.
5. Un hallazgo legal acreditado sin consecuencia legal hace fallar el parseo del informe.
6. La consecuencia legal y el copy pasan el parser real; la rúbrica da 50 con severidad `grave`.

## Integración en el worker (E4-4)

- Integrada en `assemblePublicAuditBaselineAggregateV2` mediante `public-audit-before-choice-legal-findings-v2.ts`: un hallazgo por proveedor, grupo de hechos, consecuencia `es-lssi` y `summaryCode: "confirmed_legal_violation"`.
- Se publica solo cuando el procesador con navegador adjunta hechos de la observación antes de elegir. Procesador y activación pendientes: [`public-audit-v2-browser-processor.md`](public-audit-v2-browser-processor.md).
- El parser de consecuencias no tiene campo para la tipificación «leve» ni para el artículo de obligación (22.2). Se registran en esta especificación y no en el esquema.
- Estado: la composición del worker ya ensambla la regla A (`public-audit-before-choice-legal-findings-v2.ts`, invocado desde `public-audit-baseline-aggregate-v2.ts`). Solo se activa cuando el procesador con navegador está registrado, lo que hoy no ocurre en producción.

## Decisión del desarrollador (2026-12-16)

- La regla A es una **infracción acreditada**: cookies o almacenamiento de rastreo detectados antes de cualquier elección de consentimiento, sin interactuar con el aviso, en un navegador limpio. Su severidad sigue siendo `grave` (mínimo del modelo para hallazgos acreditados).
- Regla B (peticiones sin cookie propia): solo hecho medido; hay que evaluar si la petición lleva identificador o datos del usuario o ejecuta algo.
- **Requisito futuro, no implementado:** tras rechazar el consentimiento, las cookies de rastreo deben eliminarse; si persisten, es otra infracción. También interesa detectar el cambio a métodos sin cookies (scripts que siguen enviando datos). Exige interactuar con el aviso, lo que la primera entrega excluyó expresamente: necesita toma de requisitos propia (una pregunta por turno) antes de especificarse.
