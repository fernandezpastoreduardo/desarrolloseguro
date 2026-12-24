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
5. **Casilla de autorización** (componente común con `/app/v2/`).

## Casilla en `/app/`

- Consultar una dirección **no pide nunca un análisis**. Sin informe, el portal muestra «Aún no hay un informe», la casilla y el
  botón «Solicitar análisis». Consultar un informe existente no exige la casilla.
- Texto (dictamen 38, punto 5): «Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis.»
- Solicitar sin marcarla (punto 8): no se envía nada, el foco va a la casilla y junto a ella aparece «Debes confirmar que eres
  titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta
  autorización.» No se anuncia ningún análisis ni informe.
- La casilla se desmarca al consultar otra dirección. Volver a solicitar tras un error también la exige.
- La ayuda del formulario deja de prometer que el análisis se inicia solo.
- Servidor: `POST domains/:hostname/analysis-requests` ya exige `authorized: true`; no cambia ni necesita migración.

## Criterios de aceptación

- Un informe V1 guardado con cuantía y artículos sancionadores se carga y ni la respuesta de la API ni la vista los contienen.
- Sin casilla marcada y sin pulsar «Solicitar análisis» no hay ninguna petición `POST`.
