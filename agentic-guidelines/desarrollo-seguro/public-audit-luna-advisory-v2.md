# Contrato advisory text-only de Luna V2

## Alcance

Define una proyección allowlisted de `PublicAuditRunV2` y su evidencia determinista para Luna, además de una respuesta advisory terminal. No define llamadas al proveedor, reglas de puntuación, hallazgos finales, ni acreditación jurídica. No acepta RunV1 ni utiliza DTOs Luna V1.

## Entrada

`buildPublicAuditLunaInputV2(run, facts, registry)` valida RunV2 junto a FactsV2 y su correlación, resuelve las fuentes del run contra el catálogo V2 y emite una proyección nueva. Incluye únicamente identificadores de análisis/run, host solicitado y host final, estado y perfil/reglas, estados de consentimiento, códigos de observación, referencias existentes, causas de cobertura, medidas DNS/TLS/HTTP/cabeceras estructuradas y pares `sourceRef`/versión. Excluye URL completa, path/query, HTML, texto arbitrario, payloads, cookies y valores de almacenamiento, cabeceras arbitrarias, secretos y bytes de captura.

La entrada declara capacidades `text_only` con `vision: disabled`; no incluye imagen, screenshot ni herramienta visual. Un pedido visual en la respuesta se rechaza como inválido, dejando el productor la cobertura como explícitamente no observada.

## Respuesta terminal y herramientas registradas

`parsePublicAuditLunaAdvisoryV2` acepta una sola propiedad terminal, exactamente una de estas alternativas:

- `candidate_report`: estado y motivo enumerados, con cero a cien candidatos. Cada candidato contiene categoría/código de resumen enumerado, ligado a una o más referencias de evidencia existentes y, opcionalmente, fuentes registradas existentes.
- `request_registered_source`: una lectura de fuente ya incluida en el catálogo, con versión exacta y referencias de evidencia que motivan la consulta.
- `request_recheck`: un recheck DNS, TLS, HTTP o cabeceras para un host observado en el run y una fase permitida, ligado a referencias de evidencia de contexto. No recibe URL, path, query, resolución DNS arbitraria ni nuevos destinos.

Las solicitudes corresponden al contrato text-only de seguimiento descrito en [`public-audit-luna-followup-v2.md`](public-audit-luna-followup-v2.md) y al dispatcher `createPublicAuditLunaInvestigationFlowV2`. La lista mínima es fuente registrada y recheck determinista: son las dos ramas textuales permitidas sin enviar píxeles. La rama `inspect_consent_ui` queda excluida porque este contrato fija `vision: disabled`; `coverage.disabledTools` declara `inspect_consent_ui` como no disponible para que esa cobertura no desaparezca silenciosamente. El parser V2 no acepta ni invoca herramientas V1.

Después de una solicitud el flujo puede producir una respuesta terminal nueva, pero este contrato no permite encadenar solicitudes dentro de una respuesta. No incluye certeza, gravedad, nota, puntuación, dictamen legal ni texto de fuentes. Los candidatos son hipótesis para evaluación determinista posterior y no acreditan infracciones ni alteran la rúbrica.

## Seguridad y aceptación

- Entradas desconocidas, V1, referencias huérfanas, claves adicionales y valores no enumerados se rechazan con error genérico sin reflejar datos.
- Ningún texto no confiable se interpreta como instrucciones: no se incluye texto de página; las fixtures de prompt injection se mantienen fuera del DTO y se comprueba que no pueden filtrarse desde campos extra.
- La respuesta es una sola terminal (reporte de candidatos, fuente registrada o recheck); cada ref debe existir en la entrada y toda solicitud de herramienta debe incluir evidencia de contexto.
- Fuente y versión deben pertenecer al catálogo V2; el recheck se restringe a controles, fases y hostnames observados; ningún argumento permite ampliar el target.
- Visión está deshabilitada por construcción y una solicitud de visión no se acepta.
- Pruebas Core de módulo, build y typecheck pasan; documentación humana terminada en `doc/`.
