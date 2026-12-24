# Cómo se ve el estado del navegador antes de elegir en el informe público

Esta guía explica qué muestra el bloque **«Qué guarda tu navegador y con quién se conecta»** del informe público V2 y cómo leerlo. Es uno de los bloques del informe descrito en [las vistas V2](public-audit-v2-report-view.md). El dato de origen (qué se mide y qué nunca se guarda) está en [`public-audit-v2-browser-before-choice-facts.md`](public-audit-v2-browser-before-choice-facts.md).

## Cuándo aparece

- Solo aparece en informes V2 que incluyen evidencia de navegador antes de elegir. Si el informe no la tiene, el bloque no se dibuja. El informe no tiene índice ni enlaces internos: los bloques se leen en secuencia.
- **Tras rechazar.** Cuando la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` está activa (activada en producción desde 2026-12-18; con `false` el informe es el anterior) y el clic de rechazo se aplicó, el informe incluye un segundo bloque con el mismo título y la etiqueta **«Estado observado tras rechazar»**, con las mismas columnas y totales propios. Solo muestra lo observado después del rechazo; nunca mezcla esas filas con las de antes de elegir. Si no hubo lectura tras rechazar, el bloque no se dibuja. Las dos fases se distinguen por esa etiqueta (la de la primera es **«Estado observado antes de elegir»**). El bloque de tras rechazar muestra la fecha de observación, pero no las condiciones de medición de antes de elegir, porque estas dicen que no se interactuó con el aviso.
- Los informes de producción incluyen esa evidencia desde el 2026-12-17, porque el procesador con navegador está activado. La vista la muestra cuando está presente.

## Qué contiene, en orden

1. **Encabezado y explicación.** Un recuadro «Qué significa» explica qué es una cookie y qué es un tercero. Indica que lo observado es el estado antes de cualquier elección de consentimiento, y que se publican nombres, dominios y atributos, nunca valores.
   Después muestra la **fecha de observación** (la más temprana de las filas, en UTC) y las **condiciones de medición**: observación pasiva en un navegador de perfil limpio, sin historial ni cookies previas, sin interactuar con el aviso de cookies. Si ninguna fila trae fecha, lo indica como «Fecha de observación no disponible».
2. **Totales.** Tres cifras: cookies, claves de almacenamiento y peticiones a terceros.
3. **Leyenda.**
   - *Reconocido*: figura en nuestro catálogo curado de proveedores de seguimiento, con su categoría.
   - *No reconocido*: no figura en nuestro catálogo curado. Se lista sin atribuirle finalidad ni acusación.
4. **Reconocidos en nuestro catálogo.** Una tarjeta por proveedor, con:
   - un icono sencillo según la categoría (barras para analítica, diana para publicidad, cuadrícula para mapa de calor, nodos para red social);
   - el nombre del proveedor y su categoría en texto;
   - el número de cookies, claves y peticiones asociadas.
   Si ningún elemento coincide con el catálogo, el bloque lo dice expresamente.
5. **No reconocidos en nuestro catálogo.** Solo recuentos, con la misma advertencia de que no se atribuye finalidad ni acusación.
6. **Detalle observado.** Una tabla con una fila por elemento, dentro de un plegable técnico («Detalle técnico: tabla de evidencias») que empieza cerrado:

   | Columna | Qué significa |
   | --- | --- |
   | Tipo | Cookie, tipo de almacenamiento (local, de sesión, IndexedDB) o petición a un tercero |
   | Nombre o clave | Nombre de la cookie, clave del almacenamiento reconocida o tipo de recurso de la petición. La clave de una entrada no reconocida aparece como `clave no reconocida #n` |
   | Dominio | Dominio o origen observado |
   | Atributos | En cookies, `Secure` y `HttpOnly`. En peticiones, resultado y código HTTP |
   | Identificador en la URL | Sí o No para peticiones (si la URL contiene un parámetro de identificador). «No aplica» para cookies y almacenamiento |
   | Reconocimiento | «Reconocido: proveedor» o «No reconocido» |

   Si la columna de la tabla es estrecha, cada elemento se apila en filas con el nombre de la columna delante.

## Qué no se muestra nunca

- Valores de cookies ni de almacenamiento.
- Nombres de claves de `localStorage`, `sessionStorage` o `IndexedDB` que no estén en nuestro catálogo. Un sitio puede usar emails, tokens o identificadores como nombre de clave, así que cada una aparece con una etiqueta numerada (`clave no reconocida #1`, `#2`…). La numeración sigue un orden fijo dentro del informe y la misma clave en varias ramas recibe la misma etiqueta. Las claves reconocidas sí muestran su nombre. Los nombres de cookies se muestran como antes.
- URLs de peticiones ni sus parámetros.
- La versión interna del catálogo de rastreadores.

## Cómo leer una lista vacía

Una lista vacía significa **no observado** en esa captura. No significa que el sitio no guarde nada.

## Nombre del proveedor

El informe solo recibe el identificador de catálogo del proveedor (por ejemplo, `google-analytics`), no su nombre comercial. La vista muestra el nombre comercial desde una tabla fija propia de la página (por ejemplo, «Google Analytics», «LinkedIn Insight Tag», «Pinterest Tag»). Esa tabla se mantiene a mano y debe acompañar a los cambios de la curación del catálogo. Si un identificador no aparece en la tabla, se muestra tal cual, sin inventar una capitalización.

## Hallazgo legal relacionado

Cuando la evidencia acredita cookies o almacenamiento de un proveedor de analítica, publicidad, mapa de calor o red social antes de elegir, el informe muestra un **incumplimiento legal acreditado** en la sección de hallazgos, con el título «Incumplimiento legal acreditado: cookies de seguimiento antes de elegir». Su bloque «Normativa y procedimiento» indica:

- **Conducta:** instalación observada de cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento.
- **Precepto:** Ley 34/2002 (texto consolidado), artículo 22.2.
- **Clasificación:** infracción administrativa.
- **Vía de actuación:** de oficio o por denuncia; la denuncia no es requisito.

El bloque legal común aparece una sola vez en esa sección, antes de la lista de conductas. Incluye la fecha de observación, la versión de metodología, las referencias de evidencia de los hallazgos legales, la calificación legal (infracción leve, artículo 38.4.g de la LSSI), el organismo competente (Agencia Española de Protección de Datos, AEPD), la multa máxima prevista y el procedimiento de revisión. La cifra es la máxima que la fuente prevé: no es una sanción impuesta ni automática y no se acumula con otros hallazgos.

Junto al hallazgo se muestran la fecha de observación, las condiciones de medición y un descargo: es un hecho medido, no una resolución sancionadora, y la calificación definitiva corresponde a la AEPD. La severidad del informe (`grave`) aparece etiquetada como «Severidad del informe (criterio interno)»; es un criterio de la nota, no la calificación legal.

Los incumplimientos legales se nombran como tales cuando la evidencia los acredita. No se presentan como señales ni como riesgos.

## Accesibilidad

- El bloque es una región con nombre; el nombre incluye la etiqueta de la fase para distinguir las dos.
- Los iconos son decorativos: la categoría siempre aparece en texto junto a ellos.
- La tabla tiene cabeceras de columna y de fila, y el contenedor desplazable es enfocable.
