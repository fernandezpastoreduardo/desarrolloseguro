# Diagnóstico por etapas del navegador LAB-04

## Alcance

Registrar el avance del runner Chromium del laboratorio LAB-04 para distinguir
fallos al crear el contenedor, iniciar Chromium, abrir la UI, validar la entrada,
solicitar el análisis y esperar el estado terminal. Las trazas sirven al runner y
a sus logs de CI; no cambian el producto ni los resultados del informe.

## Eventos

El script y el runner escriben eventos de texto estables, con prefijo
`LAB-04_STAGE`, para el arranque del contenedor y al comenzar y terminar cada
frontera asíncrona: `browser_launch`, `ui_navigation`,
`ssrf_preflight`, `first_analysis_request`, `expected_first_failure`,
`retry_admission`, `job_polling`, `report_rendered` y `runner_complete`.
Los eventos de fallo incluyen solo el nombre de la etapa, una categoría de error
allowlisted y, cuando existe, un código HTTP o código de error normalizado.
Un `TimeoutError` de Playwright se registra como `code=TIMEOUT` (no `UNKNOWN`).
Cuando una espera de elemento falla, el runner emite además una línea
`phase=missing expected=<elemento> found=<recuentos> admissions=<estados HTTP>` con
recuentos de botones, casillas y alertas, y los estados de admisión; nunca texto.

Flujo de `/app/` (sustituido por dictamen 42 + decisión del usuario; ver
[`public-analysis-request-conditions.md`](public-analysis-request-conditions.md)): consultar no lanza análisis. La etapa
`explicit_request` comprueba que hasta pulsar no hay ninguna admisión y que no hay casilla, y pulsa «Solicitar análisis»
una vez; después se espera «Volver a solicitar análisis» (`expected_first_failure`).

No se escriben URL, hostname, query, cuerpo de página o API, cabeceras, cookies,
tokens, contenido del informe, mensajes de excepción libres ni valores de usuario.
El identificador efímero del laboratorio tampoco se registra.

## Criterios de aceptación

1. Cada etapa aparece antes y después de su operación asíncrona, de modo que el
   último marcador permite localizar una espera o fallo sin inferencias.
2. Los errores desconocidos se registran como `UNKNOWN`; no se serializa el texto
   libre de la excepción.
3. Un contrato verifica que los marcadores están en el orden del flujo y que los
   logs no interpolan URL, hostname o contenido variable.
4. LAB-04 completo pasa localmente y en CI. El informe final se presenta y persiste,
   y la repetición de solicitud queda admitida por el runner.
