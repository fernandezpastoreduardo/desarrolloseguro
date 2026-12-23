# Reconocimiento de Adobe Analytics (`adobe-analytics`) en V2

Estado: especificación (2026-12-23), actualizada con el dictamen n.º 23, sección D. Fuentes: dictamen n.º 22, sección 4, y dictamen n.º 23, sección D (decidido por el abogado, sustituye a la decisión previa sobre subdominios, identificadores y dominios propios). Ambos se registran en la memoria del proyecto.

## Alcance

- Reconocer, como regla de petición, peticiones asociadas a Adobe Analytics que incluyan un identificador de visitante con valor (`mid`, `aid` o `vid`), en las condiciones de host y ruta de esta spec.
- Publicar el literal aprobado del identificador observado, sin valores ni URL completa.
- Clasificar como analítica de visitantes (categoría `analytics`).

Fuera de alcance: conectar la regla al informe o a la captura del navegador (ver «Pendiente»); penalizar por sí misma; declarar exenciones; publicar duraciones; acreditar la presencia de Adobe a partir de un dominio propio sin evidencia.

## Hosts

- Adobe: `2o7.net` y `data.adobedc.net`, y sus subdominios válidos (`cuenta.2o7.net`, `cuenta.data.adobedc.net`). El límite de dominio es estricto: `cuenta.2o7.net.ejemplo.com`, `falso2o7.net` y `evil2o7.net` no son Adobe.
- Dominio propio (cualquier otro host): no se reconoce por nombre. Solo produce el resultado «tecnología asociada no confirmada» (ver más abajo). Confirmarla exige evidencia de configuración y de tráfico, que esta regla no verifica.

## Ruta

- `/b/ss/` es un prefijo de ruta: `/b/ss/rsid/1/...` se confirma.
- `/foo/b/ss/...` no es válido, y `/b/ss/` aparece en la query no es válido.
- La ruta exacta `/b/ss/` sin más segmentos es un indicio no confirmado.

## Identificadores

Se considera solo el parámetro con valor no vacío (tras recortar espacios). Son sensibles a mayúsculas.

| Parámetro | Tipo | Literal aprobado |
|---|---|---|
| `mid` | `ecid` (Experience Cloud ID) | «Se observó una petición asociada a Adobe Analytics que incluía un identificador ECID (`mid`), utilizado por Adobe para asociar mediciones a un visitante.» |
| `aid` | `legacy_visitor` (identificador heredado, `s_vi`) | «Se observó una petición asociada a Adobe Analytics que incluía un identificador heredado de visitante (`aid`).» |
| `vid` | `implementation_visitor` (proporcionado por la implementación) | «Se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante proporcionado por la implementación (`vid`).» |

Los literales describen el hecho observado; no afirman infracción. Varios identificadores producen un literal por tipo, en el orden mid, aid, vid.

## Resultados

1. **Confirmado** (`status: "confirmed"`): host de Adobe, ruta `/b/ss/<algo>` e identificador con valor. Categoría `analytics`, `consentExemption: "not_presumed"`, tipos de identificador y literales.
2. **Indicio no confirmado** (`status: "indication_not_confirmed"`): host de Adobe, ruta exactamente `/b/ss/` e identificador con valor.
3. **Tecnología asociada no confirmada** (`status: "technology_not_confirmed"`): host que no es de Adobe, ruta que empieza por `/b/ss/` e identificador con valor. No acredita Adobe.
4. Cualquier otra entrada no se reconoce (`null`).

## Reglas comunes

- No se presume exención de consentimiento. La regla queda sujeta a evaluación.
- Sin penalización automática: reconocer la petición no genera por sí misma un hallazgo ni cuenta como incumplimiento. El ECID tampoco se eleva a incumplimiento (reserva de medición de audiencia de la AEPD).
- No se publica ninguna duración.
- No se publica el valor del identificador ni la URL completa.

## Criterios de aceptación

- Una petición `https://data.adobedc.net/b/ss/rsid/1/...?mid=<valor>` y una `https://cuenta.2o7.net/b/ss/rsid/1/...?mid=<valor>` se confirman con tipo `ecid` y el literal de `mid`.
- `aid` y `vid` se reconocen con sus propios tipos y literales.
- Un dominio propio con `/b/ss/` y un identificador da `technology_not_confirmed`, nunca `confirmed`.
- Los dominios con sufijo falso, `/foo/b/ss/`, `/b/ss/` solo en la query, identificadores vacíos o con otro nombre no se confirman. Entradas no válidas no lanzan.
- La salida no contiene duraciones y su conjunto de claves es fijo.

## Decisiones del abogado (dictamen 23)

- Sustituyen las consultas ADB-1 a ADB-4 y la decisión previa de solo host exacto y literal ECID único. Se retiran de `textos-a-comprobar-por-el-abogado.md`.

## Pendiente

- Conectar la regla a los hechos de navegador: requiere ampliar el contrato de captura (ruta y nombres de parámetro) con una especificación previa.
- Evaluar la evidencia de configuración de dominio propio (SDK, CNAME, certificado, trackingServer) y de tráfico, como pide el dictamen 23; hoy no se verifica.
- Presentación en el informe: depende de la conexión anterior.
