# AMT1 · Retirada de cuantías, multas y formulaciones sancionadoras

Estado: especificación previa al código (norma 6). Fuente jurídica: `legal-dictamen-37-2026-12-24.md`, punto 6 (prevalece por la norma 32).

## Conflicto resuelto por el abogado

- La norma 19 de `AGENTS.md` pedía que el informe vinculara cada infracción con «multa prevista».
- El dictamen 37 §6 **sustituye** esa exigencia para el hallazgo jurídico: se eliminan la cuantía de 30.000 euros, la referencia sancionadora y cualquier formulación que parezca decisión de la AEPD (reserva del dictamen 17).
- Decidido por el abogado (dictamen 37 §6), sustituye a la decisión previa de mostrar la multa máxima legal. `AGENTS.md` no se modifica en este cambio; el conflicto queda registrado aquí.

## Texto literal aprobado (dictamen 37 §6)

Hallazgo de ausencia de aviso (`no_notice_unexempt_cookies_before_choice`), un único párrafo:

> Durante la primera carga de la página analizada, realizada en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se acreditó la instalación de cookies no exentas antes de una elección del usuario. Durante el periodo de observación no se identificó un mecanismo visible que permitiera manifestar el consentimiento antes de dicha instalación. Estos hechos pueden ser incompatibles con las obligaciones previstas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico. La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.

Bloque jurídico común de los hallazgos de cookies (`PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`): las dos últimas frases del mismo literal («Estos hechos pueden ser incompatibles… » y «La calificación administrativa…»). Elección de este cambio: el literal completo describe la ausencia de aviso, no las demás reglas.

Texto de archivo interno («Informe archivado el [fecha]. Este resumen conserva la huella del informe original.»): **no implementado**. El producto no tiene estado de informe archivado; se deja como pendiente (ver «No cambiado»).

## Alcance

Se retira de todo texto publicable o generable:

- `apps/desarrollo-seguro/core/src/public-audit-published-copy-v1.ts`: bloque jurídico común y descripción de ausencia de aviso.
- `apps/desarrollo-seguro/worker/src/public-audit-v2-no-notice-copy.ts`: párrafos jurídicos del hallazgo de ausencia de aviso.
- `apps/desarrollo-seguro/worker/src/public-audit-v2-cookie-policy-copy-texts.ts`: frases de «información insuficiente» con multa y artículo 38.4.g.
- `apps/desarrollo-seguro/web/src/public-scan-portal/legal-finding-article.tsx` y `legal-finding-labels.ts`: filas «Tipificación» y «Multa legal máxima»; el precepto y las fuentes solo muestran el artículo 22.2.
- Textos de `desarrollo-seguro/index.html` («multa prevista») y de la documentación `doc/` que citen 30.000 euros o artículos sancionadores.

Regla de prueba: ningún texto publicado o renderizado de hallazgo legal contiene «30.000», «38.4», «39.1», «43.1», «multa», «€», «euros», «Calificación legal», «infracción administrativa leve», «sancionable» ni «máxima legal».

## Informes ya almacenados

La web no muestra la cuantía ni los artículos sancionadores de un informe guardado, aunque el dato exista en su JSON. No se recalculan informes.

## Decisiones de implementación

- Precepto mostrado en el informe y en la portal: solo «art. 22.2» (deber incumplido). Se oculta la clasificación «infracción administrativa», la lista de condiciones del sancionador y la fila «Tipificación».
- «Organismo competente» (AEPD) se mantiene: indica competencia, no decisión. La fila «Multa legal máxima» y la escala sancionadora del comparador de servicios se eliminan.
- Ausencia de aviso: el párrafo jurídico es el literal completo, como único párrafo. En el resto de hallazgos legales el bloque común son sus dos últimas frases; el informe lo muestra una sola vez en «Normativa y procedimiento».
- Información insuficiente (cookies): se sustituyen las dos frases de multa y AEPD por el cierre aprobado.
- `para-empresas.html`: se eliminan la cuantía y los artículos sancionadores de la LSSI (38.4.g, 39.1.c, 43.1) y la escala del RGPD (art. 83.5). El precedente Vueling (sanción judicial a un tercero) se mantiene y queda para revisión del abogado.
- `index.html`: «multa prevista» pasa a «incumplimiento legal acreditado… organismo competente».
- Test «coincide con el dictamen #10» sustituido por dos comprobaciones: título del dictamen #10 y literal del dictamen 37 §6 (leído del fichero copiado).
- Una expectativa de forma de precepto se corrige de «artículos 22.2» a «artículo 22.2» (singular, un solo precepto).

## No cambiado (y por qué)

- Modelo de datos `sanction`, `articles`, `maximumAmount` y su validación (`core/src/legal-cookie-findings.ts`, `public-audit-published-report-legal-v1.ts`, bases legales de tracker y `no-notice-legal.ts`): cambiarlo exige especificación de datos y migración. Las migraciones `043` y `061` fijan `maximum = 30000` en restricciones; no se editan migraciones ya aplicadas.
- Comentarios de código que citan 30.000 euros (no se publican).
- Documentos internos de `agentic-guidelines/` (dictámenes anteriores, guías legales): son referencias históricas. Este dictamen 37 los sustituye en lo jurídico.
- `desarrollo-seguro/para-empresas.html` (precedente de otra entidad, sanción impuesta a un tercero): no es decisión sobre el sitio auditado; se deja para revisión del abogado.
- Estado interno `infraccion_legal_acreditada` y textos «Incumplimiento legal acreditado»: son estados y títulos ya aprobados, no cuantías ni decisiones de la AEPD.
- Norma 19 de `AGENTS.md`: sin cambio; ver conflicto resuelto arriba.

## Pruebas (rojo primero)

- `core/src/public-audit-amt1-approved-legal-literal.spec.ts`: literal del hallazgo de ausencia de aviso y del bloque común; ningún texto de hallazgo legal contiene las formulaciones prohibidas.
- `worker/src/public-audit-amt1-no-sanction-copy.spec.ts`: textos del worker sin formulaciones prohibidas.
- `web/src/public-scan-portal/legal-finding-article.spec.tsx`: la tarjeta legal no muestra multa, tipificación ni artículos distintos de 22.2.
