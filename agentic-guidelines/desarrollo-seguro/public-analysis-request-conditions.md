# Pedir un análisis sin casilla: aviso junto al botón y condiciones de uso

**Origen:** dictamen 42 (2026-12-25) y decisión posterior del usuario sobre la casilla. La decisión del usuario anula los
puntos 1, 3 y 5 del dictamen 42. Sustituye a la casilla de los dictámenes 37 (punto 5) y 38 (puntos 5 y 8).
Alcance: `/app/v2/` y `/app/`. No incluye la auditoría privada ni Grumphya.

## Comportamiento

1. **No hay casilla** ni mensaje «Debes confirmar…». El botón lanza el análisis directamente.
2. Junto a cada botón que pide un análisis se ve la frase «Al pulsar «NOMBRE DEL BOTÓN», visitaremos la web como lo haría
   cualquier persona y prepararemos un informe.» y el enlace «Condiciones de uso»
   (`/desarrollo-seguro/condiciones-de-uso.html`). Nombres: «Auditar» y «Reintentar» en `/app/v2/`; «Solicitar análisis» y
   «Volver a solicitar análisis» en `/app/`.
3. Consultar una dirección en `/app/` sigue sin pedir ningún análisis.
4. Cuando `/app/` pide un análisis y el servicio responde con un informe ya existente (`cached`), se muestra «Este resultado
   corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.». `/app/v2/` no recibe hoy ese
   resultado; si se integra el límite por dominio (migración 107), debe mostrar el mismo literal.

## API

`POST …/analysis-requests` (V1 y V2) acepta `{ "targetUrl" }` y también `{ "authorized": true, "targetUrl" }`, que envían
clientes anteriores. El campo de confirmación no se exige ni se guarda. `authorized` con cualquier otro valor, u otra forma
del cuerpo, sigue siendo 400 `analysis_authorization_required` (código público que se conserva por compatibilidad). La web ya
no envía el campo, así que la API se despliega a la vez que la web o antes, y se revierte después o a la vez.

No hay registro de aceptación, ni migración, ni purga nueva.

Siguen igual, con prueba sin el campo de confirmación: validación del nombre y de la dirección (IP, nombres reservados,
hostname distinto), protecciones de salida del worker (anti-SSRF), un trabajo activo por dominio, capacidad de cola y
`PublicScanRateLimitGuard`.

## Página «Condiciones de uso»

Página estática, sin plazos ni preceptos, con texto provisional anotado en
[`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md) (sin marcas visibles en la página). Contenido:
solo recursos públicos; sin zonas privadas ni elusión de controles; frecuencia; rectificación por
`contacto@desarrolloseguro.org` con enlace al procedimiento de `metodologia.html`. No hay formulario de rectificación.

**Enlace del informe:** es público (decisión del usuario, 2026-12-26). La página lo llama «enlace no indexado»
(dictamen 53 §11), nunca «privado», y dice que cualquiera que lo tenga puede consultar el informe y que este
aparece en el historial de informes de su dominio. La segunda frase es provisional hasta que la apruebe el abogado.
Lo comprueba `scripts/test-public-site-pages.mjs`.

**Versión:** la página muestra «Versión de estas condiciones: 26 de diciembre de 2026.» (decisión del usuario,
2026-12-26). La anterior fue la del 25 de diciembre de 2026 (dictamen 52). La fecha cambia con cada cambio de
texto; no se registra al pedir un análisis ni la valida la API.

**Frecuencia:** la página solo afirma lo que hace el código: no se inicia otro análisis de un dominio mientras hay uno en
marcha y se limitan las solicitudes seguidas. El límite de «un análisis cada 10 minutos por dominio» no está en esta base
(es la migración 107 de `nodo/FLW2`); la frase se añade cuando se integre.

## Criterios de aceptación

- Ninguna pantalla que pide un análisis tiene casilla; un clic (o Enter) envía un único `POST` con `{ targetUrl }`.
- La frase y el enlace se ven junto al botón a 320, 390 y 1440 sin desplazamiento horizontal nuevo.
- La página de condiciones se publica en el build, con CSP y navegación comunes.
