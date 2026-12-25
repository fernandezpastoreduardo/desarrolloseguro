# AMT-V1 · Dictamen 38 (sección B) en `/app/`, la home estática y `para-empresas`

El usuario autorizó aplicar el dictamen en V1. Base jurídica: [`legal-dictamen-38-2026-12-24.md`](legal-dictamen-38-2026-12-24.md)
(sección B) y [`legal-dictamen-37-2026-12-24.md`](legal-dictamen-37-2026-12-24.md) §6. Decidido por el abogado, sustituye a las
decisiones previas (norma 32), incluida la norma 19 de `AGENTS.md` en lo relativo a la «multa prevista».

No incluye `public-audit-v2` (ni su copy publicado), la auditoría privada ni Grumphya.

## Alcance

1. **Sin cuantías ni clasificación sancionadora** en lo que sirve la API V1 y en lo que muestra el portal, también con informes
   ya guardados (ver [`amt2-salida-api-sin-cuantias.md`](amt2-salida-api-sin-cuantias.md)). La base de datos no cambia.
2. **Home y `para-empresas`** sin escalas de multas, multa máxima ni consecuencias administrativas presentadas como automáticas.
3. **Chips:** los que sugerían sanción pasan a «Observación técnica» (literal admitido): el sello del hallazgo legal, el de la
   ficha de categoría y el de la comparativa de proveedores en `/app/`; en la home, el sello de la lente legal y la etiqueta
   oculta de los elementos negativos de la cinta. Los estados de criterio («No cumple») no cambian. Color y forma no cambian;
   en tema claro el texto de los chips usa la tinta `--ds-danger-ink` (contraste AA).
4. **Multa judicial a Vueling:** sin ninguna mención en el producto público.
5. ~~Casilla de autorización~~ (sustituido por dictamen 42 + decisión del usuario).
6. **Literales del dictamen 39, punto 2** (tabla siguiente): sustituyen en `/app/`, la home y `para-empresas` a los textos
   no aprobados. Ningún texto presenta una infracción, multa o sanción como consecuencia automática.

## Literales del dictamen 39, punto 2

| Dónde | Literal |
|---|---|
| Título del bloque de hallazgos (`/app/`), título de la lente legal (home) y de la tarjeta 05 (`para-empresas`) | «Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro» |
| Recuento (ficha de categoría y home) | «3 hallazgos jurídicos acreditados» («1 hallazgo jurídico acreditado») |
| Resumen con hallazgo (`/app/`) y criterio fallido sin texto propio | «Se ha acreditado un hecho incompatible con el requisito indicado en este informe.» |
| Texto de la lente legal (home) y tarjeta 01 (`para-empresas`) | «La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.» |

Compuestos con esos literales y con «Observación técnica» (dictamen 38, B3), pendientes de confirmar por el abogado: la
entradilla de la home («…y hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro»), «En Legalidad hay N
criterios con observación técnica», «Hay controles con observación técnica», «Observación técnica: se detectó un servicio
externo…», el nivel «Observación técnica» del gráfico y la etiqueta de acceso a la política.

Sin cambiar, también pendientes: «Problema detectado», las negaciones («No se detectaron incumplimientos…»,
«No se detectó un incumplimiento…»), «sin base legal» en la cinta de la home, los textos de `metodologia.html` y el motivo
de certificación «existe un incumplimiento crítico» que sirve la API sin que `/app/` lo muestre.

## Casilla en `/app/`

> **Sustituido por dictamen 42 + decisión del usuario** (2026-12-25): no hay casilla. Ver
> [`public-analysis-request-conditions.md`](public-analysis-request-conditions.md).
> Del texto que sigue solo sigue vigente que consultar no pide análisis y el pie de la cabecera.

- Consultar una dirección **no pide nunca un análisis**. Sin informe, el portal muestra «Aún no hay un informe», la casilla y el
  botón «Solicitar análisis». Consultar un informe existente no exige la casilla.
- Texto (dictamen 38, punto 5): «Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis.»
- Solicitar sin marcarla (punto 8): no se envía nada, el foco va a la casilla y junto a ella aparece «Debes confirmar que eres
  titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta
  autorización.» No se anuncia ningún análisis ni informe.
- La casilla se desmarca al consultar otra dirección. Volver a solicitar tras un error también la exige.
- La ayuda del formulario deja de prometer que el análisis se inicia solo.
- El pie de la cabecera del portal dice «Consulta el informe de un dominio o solicita un análisis nuevo.»: consultar no inicia nada. En una columna queda
  entero por debajo de la tarjeta de búsqueda.
- Servidor: `POST domains/:hostname/analysis-requests` ya exige `authorized: true`; no cambia ni necesita migración.

## Criterios de aceptación

- Un informe V1 guardado con cuantía y artículos sancionadores se carga y ni la respuesta de la API ni la vista los contienen.
- Sin casilla marcada y sin pulsar «Solicitar análisis» no hay ninguna petición `POST`.

## Presentación y despliegue

- `para-empresas` tiene dos pasos (sin el precedente retirado) y la lista de pasos usa dos columnas: ni la línea ni la rejilla
  dejan una columna vacía.
- API y web se despliegan a la vez, y una vuelta atrás afecta a las dos (ver [`doc/production.md`](../../doc/production.md)).
