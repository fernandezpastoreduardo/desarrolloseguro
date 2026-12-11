# Presentación del informe público de auditoría v1

## Alcance de T14-A

Esta especificación define la experiencia visual y accesible del informe
`PublicAuditPublishedReportV1` (`public-audit-published-report-v1`). Se presenta
en una vista nueva del portal de Desarrollo Seguro y solo consume ese DTO. No
convierte el DTO `PublicReport`, no importa componentes de detalle del informe
legacy y no altera los informes históricos ni sus enlaces.

La superficie del informe se rediseña de forma sustancial. De la identidad
visual existente solo se conservan el logotipo
`/app/assets/desarrollo-seguro-logo-v1.svg` y el turquesa oscuro actual
`#004b49` como acento. El resto de colores, tipografía, composición,
componentes y tratamientos gráficos se define de nuevo para esta experiencia.
No se cargan fuentes, iconos ni recursos visuales de terceros.

La vista explica una evaluación ética y su base probatoria; no es una
certificación, una garantía de seguridad ni un sello. No publica evidencia
bruta, secretos, payloads, valores de cookies, campos de formularios,
direcciones IP, cabeceras completas, URLs de navegación con query/fragmento,
texto de excepciones ni contenido íntegro de fuentes. Presenta solo copy local
versionado y proyecciones públicas allowlisted del informe.

## Fuente de datos y estados

La vista recibe exclusivamente el objeto ya validado por
`parsePublicAuditPublishedReportV1`. Lee estos grupos sin reinterpretar el
contrato:

- Identidad de la evaluación: `reportId`, `hostname`, `finalHostname`,
  `profileVersion`, `startedAt`, `completedAt` y `status`.
- Resumen y nota: `summaryCode`, `score`, `rubric`, `factGroups` y `findings`.
- Recorrido: `timeline` en el orden recibido y `redirectChain` por hostname y
  código HTTP, sin rutas ni query.
- Consentimiento: estados de las cuatro fases `before_consent`, `rejected`,
  `accepted` y `withdrawn`.
- Observaciones, flujos y receptores: `observations`, `recipientObservationStatus`
  y `dataFlows`, con su fase, categoría, certeza y atribuciones verificadas.
- Procedencia y límites: `sources`, `evidence`, `legalConsequences`, `coverage`,
  `diagnostics` y `limitations`.

Estados sin observación no se reinterpretan como resultado negativo:

- `unavailable`, `blocked`, `failed`, `inconclusive`, `not_observed` y
  `unknown` tienen copy y presentación propios.
- `none_observed` solo permite decir que no se observaron receptores dentro de
  la cobertura declarada; no afirma que el sitio no transmita datos.
- Una atribución de servicio, empresa u organismo se presenta solo cuando el
  informe contiene esa atribución con sus referencias de evidencia y fuente.
  Hostname o IP observados no se convierten en identidad empresarial.
- La gravedad y la certeza se muestran en campos separados. Una sospecha
  (`candidate`) no se presenta como incumplimiento acreditado ni se incluye en
  el resumen de hechos confirmados.
- `summaryCode`, etapas, causa, límites y categorías se resuelven mediante los
  catálogos/copy versionados. Nunca se muestra texto libre del modelo como
  título, conclusión o etiqueta.

## Estructura de la página

### 1. Cabecera y contexto

Una cabecera de informe, sin apariencia de certificado, muestra:

- logotipo y acento de marca autorizados;
- título «Informe público de auditoría» y hostname introducido;
- destino final cuando difiere, indicando explícitamente que es una
  redirección observada y que ambos pertenecen al mismo informe;
- estado legible (`Completo`, `Incompleto` o `Fallido`), fecha de observación y
  versión del perfil;
- acceso de salto a las secciones del informe.

No usa escudos, medallas, marcas de verificación de certificación ni mensajes
que impliquen aprobación de Desarrollo Seguro.

### 2. Resumen y resultado

Es la primera sección principal tras el título. Presenta un encabezado humano
derivado del `summaryCode`, una explicación breve en español y, si existe, el
hallazgo acreditado de mayor consecuencia con su certeza y fase. Un hallazgo
legal acreditado debe nombrarse como incumplimiento legal y enlazar con el
precepto y la autoridad que figuran en `legalConsequences`.

Solo se muestra una cifra cuando `score.state === "scored"`, `score.value` es
un número y `coverage.essentialObservationStatus === "complete"`. Se acompaña
de la nota «Evaluación ética; no es certificación» y del significado del
resultado. El valor accesible se anuncia como «N de 100»; el color o un arco
gráfico nunca son la única explicación.

Si falta una observación esencial, el score es `not_evaluable` o no hay cifra
válida, no se renderiza una cifra, anillo vacío, `0`, valor previo ni promedio.
En su lugar se muestra «Nota no disponible con la evidencia actual», la etapa
afectada, causa concreta traducida desde el código allowlisted, cobertura
restante y límites relevantes. La vista no transforma este estado en
aprobado/reprobado.

Debajo del resultado se muestra una síntesis breve de las consecuencias
acreditadas, si existen, y una frase sobre el alcance temporal y de navegación.
Los candidatos o hallazgos sin certeza confirmada no aparecen como hechos
principales.

### 3. Cronología

`timeline` se presenta como una secuencia ordenada de hitos con nombres
comprensibles, estado explícito y, cuando haya `causeCode`, una explicación
concreta. Los tiempos por etapa solo aparecen si el DTO contiene ambos valores;
no se calculan ni interpolan marcas ausentes. `startedAt`/`completedAt` globales
se muestran como intervalo, no como prueba de duración por etapa.

La cadena de redirección se integra a la cronología con host de origen, estado
HTTP y host de destino. Puede agrupar saltos habituales visualmente solo si
todos siguen accesibles y en el mismo orden. Los saltos sospechosos se explican
sin ocultarlos. La cronología no muestra path, query, fragmento ni credenciales.

### 4. Estados de consentimiento

Las cuatro fases aparecen siempre y en orden —antes de elegir, rechazo,
aceptación y retirada— en una tabla semántica o tarjetas equivalentes con
etiqueta, estado y observaciones asociadas. Una fase no observada conserva la
causa o límite del DTO; no se rellena con «sin seguimiento».

La presentación diferencia el estado del mecanismo de consentimiento de las
peticiones, almacenamiento y destinatarios observados en esa fase. No afirma
que una acción se completó cuando las observaciones relevantes están
bloqueadas, ausentes o ambiguas.

### 5. Datos y destinatarios

Incluye un resumen del estado global de observación de receptores y una lista o
tabla de flujos con:

- categoría de datos, fase y hostname receptor;
- certeza de la observación;
- servicio, empresa y jurisdicción solo si el DTO aporta una atribución
  verificada con refs de evidencia y fuentes.

La vista separa el endpoint observado de la identidad atribuida. No deduce un
destinatario a partir de una IP, ni agrupa hosts en una misma empresa sin la
relación verificada que exige el contrato. Si el estado es `unknown`, lo explica
como cobertura desconocida, no como ausencia de destinatarios.

### 6. Hallazgos y consecuencias

Cada hallazgo acreditado muestra título de copy local, fase, categoría,
gravedad, certeza, explicación derivada de observaciones referenciadas y
fuentes. La gravedad tiene un indicador textual distinto de la certeza.
Hallazgos `candidate` se incluyen en una subsección «Pendiente de confirmar»,
con explicación de que no forman parte de la puntuación; se omiten si el copy
no puede explicarlos con precisión.

Cuando `legalConsequences` contiene una consecuencia vinculada a un
incumplimiento legal acreditado, se muestran conducta, norma y precepto,
organismo competente, escala económica y condiciones de aplicación, con la
fuente primaria correspondiente. No se combinan máximos de procedimientos
distintos ni se presenta la cuantía máxima como una sanción automática.

La explicación de puntuación puede detallar por grupo de hechos la penalización
por consecuencia y la penalización separada por escala acreditada. Repeticiones
de un mismo hecho se explican como una sola penalización; la multiplicidad de
organizaciones verificadas se muestra como un factor adicional cuando el
informe la acredita. No se reconstruye ni recalcula la rúbrica en el navegador:
se presenta `rubric` ya validada.

### 7. Fuentes

Cada fuente usada se presenta con `issuer`, título, clase, jurisdicción,
versión/revisión, licencia, idioma y fechas de consulta/revisión que proporcione
el DTO. Enlaces externos usan solo la URL HTTPS saneada del contrato, sin
query/fragmento; abren en contexto seguro y tienen nombre accesible que
identifica la fuente. No se descarga ni incrusta contenido de origen.

Las citas ligadas a hallazgos y atribuciones conducen a la entrada de fuente
correspondiente dentro de esta sección. Una referencia no resuelta no se
reemplaza por una afirmación sin cita.

### 8. Cobertura y límites

Al final se muestra qué controles se observaron, cuáles no, etapa y causa de
cada hueco, estado de cobertura esencial y limitaciones conocidas. Las
limitaciones visibles se expresan en lenguaje llano con copy local. La sección
permite entender qué se midió y qué no; no presenta una captura parcial como
una evaluación completa.

La nota ética y la limitación «no es certificación» aparecen también al pie,
cerca de las fuentes y la metodología, y no solo en un tooltip.

## Dirección visual y responsive

- Diseñar una jerarquía editorial de informe: resumen destacado, secciones
  agrupadas por pregunta humana y cronología legible. No reutilizar la cuadrícula
  legacy de anillos por categorías, gráficas de beta, tarjetas de criterios ni
  modal de detalles como estructura principal.
- El acento `#004b49` se usa para orientación y acciones, no para codificar por
  sí solo éxito, gravedad o certeza. Definir desde cero paletas de superficie,
  texto y estados con contraste suficiente en ambos temas si la vista forma
  parte del shell con tema claro/oscuro.
- En escritorio amplio (desde 1024 CSS px), usar una columna de lectura
  principal con anchura limitada y una navegación de secciones persistente solo
  si no compite con el informe. El resumen mantiene prioridad visual; cronología
  y paneles de fuentes/cobertura pueden compartir una grilla secundaria.
- En móvil (320–767 CSS px), colapsar a una columna en orden de lectura, convertir
  tablas en filas/tarjetas con etiquetas persistentes o una tabla con scroll
  local claramente indicado; no permitir scroll horizontal de toda la página.
  El resumen no coloca score y explicación en columnas estrechas.
- Entre 768 y 1023 CSS px, reorganizar de forma fluida sin fijar anchos que
  corten hosts, títulos o URLs de fuente.
- Usar SCSS propio del nuevo componente. No añadir dependencias, fuentes
  remotas, imágenes ni scripts externos. Respetar `prefers-reduced-motion` y
  evitar animación que distraiga de la lectura o comunique un resultado solo con
  movimiento.

## Accesibilidad e interacción

- Estructura semántica: un `h1`, jerarquía de encabezados sin saltos, regiones
  con nombres descriptivos, `<ol>` para cronología, listas para hallazgos y
  `<dl>`/tabla semántica para fases, fuentes y atributos. Evitar tablas de
  maquetación.
- El orden DOM es el orden visual y de lectura. El enlace de salto permite ir al
  contenido principal y los enlaces de navegación llevan a encabezados
  identificables.
- Todo control funciona con teclado; foco visible y no oculto por cabeceras
  persistentes. No hay información que aparezca solo al pasar el puntero. Si
  hay desplegables, usar `<details>/<summary>` o controles con nombre y estado
  accesible.
- Texto y controles mantienen contraste WCAG AA; los estados se expresan con
  texto/icono etiquetado además del color. No colocar texto esencial sobre
  imágenes o gradientes de contraste variable.
- Copy en castellano claro, sin siglas sin explicar y sin frases largas en
  etiquetas. Números, fechas y unidades se anuncian en texto; los gráficos son
  decorativos cuando duplican esa información.
- Un score se lee una vez como texto completo. Su gráfica tiene `aria-hidden`
  si es redundante; si no, proporciona nombre/valor/unidad equivalentes.
  Cronología y tarjetas no producen una ráfaga de anuncios `aria-live`; mensajes
  de estado dinámicos de carga/error usan una región apropiada y concisa.
- Los enlaces a fuentes indican el destino por nombre y distinguen enlaces
  externos. Los enlaces no dependen de iconos sin texto alternativo.
- Evitar que el foco se pierda en filtros, modales o contenido plegable; la
  presentación del informe no requiere modal ni interacción para leer los datos
  esenciales.

## Aceptación previa para implementación T14

1. Un fixture de informe completo muestra resumen, cifra ética, hitos,
   redirecciones, cuatro estados de consentimiento, flujos, atribuciones,
   hallazgos, fuentes, cobertura y límites sin usar campos legacy.
2. Fixtures `incomplete`, `failed` y `score.state = not_evaluable` nunca muestran
   cifra, `0`, anillo vacío ni valor de historial como nota actual. Presentan
   etapa/código de causa y cobertura concreta.
3. Pruebas adversariales garantizan que el componente no representa evidencia
   cruda ni valores arbitrarios; los hosts solos no se etiquetan como empresa,
   servicio o jurisdicción; las sospechas conservan el estado candidato.
4. Pruebas de accesibilidad automatizadas y verificación manual de teclado y
   lector de pantalla cubren orden, encabezados, etiquetas, foco, anuncios y
   alternativas textuales. Los estados de fase/gravedad/certeza son
   comprensibles sin color.
5. Capturas y comprobación visual en 320, 390, 768, 1024 y 1440 CSS px, además
   de zoom 200 %, verifican orden, legibilidad, foco y ausencia de overflow.
   Lighthouse de laboratorio cumple umbrales vigentes para escritorio y móvil.
6. La UI legacy continúa aceptando informes históricos con sus contratos y
   presentación originales. Se prueba el recorrido con el DTO nuevo desde API
   hasta página de informe, sin derivar certificación, sello o estado privado.
7. El SCSS del informe se limita a su nueva vista/componente; solo se conservan
   el logotipo y el acento de marca señalados. Después de verificar la
   implementación, se documenta el informe para personas en `doc/` y se limpia
   `wanna-bes.md` de cualquier elemento implementado.
