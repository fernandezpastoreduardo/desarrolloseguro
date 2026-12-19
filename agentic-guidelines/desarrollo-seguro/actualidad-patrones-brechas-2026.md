# Artículo de patrones en las brechas de diciembre de 2026

## Objetivo

Ofrecer a personas lectoras una lectura por patrones de las brechas comunicadas
en diciembre de 2026, con fuentes y fuerza de cada caso, sin atribuir causas
comunes que las fuentes no sostienen. Es un artículo nuevo de Actualidad, no
sustituye al informe `brechas-2026.html`.

## Alcance

- Nueva página `desarrollo-seguro/actualidad/patrones-brechas-diciembre-2026.html`
  con título «Seis patrones en las brechas comunicadas en diciembre: de las
  consultas masivas al compromiso de terceros».
- Estructura: entradilla; diagrama SVG de seis patrones; tabla
  «Patrón | Casos»; un bloque por caso con fecha, datos afectados, qué dijo la
  entidad y fuente; recuadro «Qué no sabemos»; consejos prácticos para
  personas; aviso final con la misma estructura que `brechas-2026.html`.
- Una tarjeta nueva en la cuadrícula de `desarrollo-seguro/actualidad.html`,
  colocada justo después de la tarjeta principal. La tarjeta principal
  (`brechas-2026.html`) no cambia.
- «Últimos artículos»: el nuevo artículo entra en la lista lateral de los seis
  artículos existentes, con el criterio ya vigente (orden editorial, se excluye
  el abierto, cinco enlaces).
- Enlace cruzado desde `brechas-2026.html` hacia el nuevo artículo.
- Diagrama SVG propio (`desarrollo-seguro/assets/actualidad/patrones-brechas-2026.svg`)
  con seis patrones numerados, título y descripción accesibles, colores fijos
  del sistema (fondo turquesa muy oscuro, acento `#5ff2de`, turquesa oscuro
  `#00645f`). Sin dependencias ni recursos externos. Se usa en el cuerpo del
  artículo. Su versión rasterizada optimizada (WebP y JPEG de respaldo, 960 × 640)
  sirve de portada, de tarjeta y de miniatura en «Últimos artículos».

## Patrones y casos

| Patrón | Casos |
|---|---|
| Consultas masivas no autorizadas | Agencia Tributaria |
| Compromiso de terceros | SEUR, Chollometro, plataforma de aficionados de LaLiga (caso publicado en el informe de brechas) |
| Exposición de credenciales | Renfe (resumen y enlace al informe de brechas) |
| Exposición de datos financieros | Redsys |
| Acceso a repositorios documentales | Aena |
| Exposición de datos especialmente sensibles | HM Hospitales |

Los patrones son una clasificación editorial por tipo de dato o vía descrita en
la fuente. No implican causa, autor ni método comunes.

Casos excluidos o en seguimiento:

- Waves Audio: excluido.
- Booking, Milanuncios e iLovePDF: no tienen fuente primaria verificada por el
  editor. Se mencionan en una nota «casos en seguimiento» sin datos concretos y
  sin nombres; no se incluyen en la tabla.
- Cualquier caso sin enlace verificable o sin aviso directo recibido por el
  editor se deja fuera.

## Reglas editoriales

1. Solo se afirma lo que sostiene la fuente indicada en ese caso. Se usan
   «según», «comunicó», «informó» y «podría» cuando la fuente no es concluyente.
2. No se atribuyen causas que la fuente no dé. En SEUR, la causa de terceros
   solo se menciona como atribución de medios, citada como tal.
3. No se nombra al proveedor de terceros salvo que la fuente lo haga. En
   Chollometro, el proveedor no se nombra.
4. No se dice que un proveedor «recibió» o «vendió» datos.
5. No se atribuye ilegalidad a nadie. No se usan palabras como «ilegal»,
   «incumplió» o «infringió». Se describe lo comunicado: acceso no autorizado,
   consultas no autorizadas, publicación sin autorización, cuando la fuente lo dice.
6. Cifras solo si las publica la entidad. Si hay discrepancia, se muestran
   ambas con su origen. En Redsys: 500.000 tarjetas potencialmente comprometidas
   según su comunicado, y 2–3 millones según fuentes bancarias citadas por El
   Confidencial.
7. Fechas con «según el comunicado» o «según el aviso» cuando procede.
8. Cada caso indica su fuerza de fuente con una de estas etiquetas:
   - «Comunicado oficial enlazado»: comunicado o aviso público con URL.
   - «Aviso de la entidad» o «Aviso recibido por correo»: comunicación privada
     recibida por el editor, sin enlace público; se declara expresamente.
   - «Según medios»: cita el medio con enlace, sin fuente primaria verificada.
   - Un caso puede tener varias etiquetas si mezcla hechos oficiales y atribuciones
     de prensa (SEUR, Aena, HM, Redsys).
9. Renfe se resume en una línea y enlaza al informe de brechas; no repite fechas
   ni datos nuevos.
10. El artículo no emite juicios sobre la gravedad de los incidentes ni sobre
    la respuesta de las entidades más allá de lo que dicen.

## Límites y privacidad

- Renderizado estático. Sin scripts, cookies, analítica ni peticiones a terceros
  al cargar la página. Los enlaces externos solo se piden cuando la persona los abre.
- Se reutiliza la plantilla de artículo (`article-layout`, portada, «Últimos
  artículos»). Los estilos nuevos se escriben en SCSS y no añaden colores literales
  en los parciales de Actualidad.
- Ninguna dependencia nueva.

## Criterios de aceptación

1. La página existe en la ruta indicada, con un único `h1`, idioma `es-ES`,
   `noindex, nofollow` como el resto de Actualidad, y su título en `<title>`.
2. La tabla tiene las columnas «Patrón» y «Casos», con los seis patrones y los
   casos de la tabla de esta especificación.
3. Cada caso tiene bloque propio con fecha, datos afectados, lo que dijo la
   entidad, fuente enlazada (o declarada como aviso privado) y su etiqueta de
   fuerza.
4. El diagrama SVG tiene `<title>` y `<desc>`, texto legible en escritorio y
   móvil y no depende de recursos externos.
5. La cuadrícula de Actualidad muestra la tarjeta nueva junto a la principal y
   la tarjeta usa la misma estructura que las demás.
6. Los seis artículos existentes muestran el nuevo artículo en «Últimos artículos»
   según el criterio vigente, con miniatura y título enlazados.
7. `brechas-2026.html` enlaza al nuevo artículo.
8. El aviso final es el de `brechas-2026.html`, sin cambios de redacción.
9. No se emiten peticiones externas al cargar la página ni se añaden scripts.
10. `doc/` explica el artículo y los límites de sus casos si procede; no se
    añade a `wanna-bes.md` ni se retira nada de él por esta tarea.

## Matriz de verificación por caso

| Caso | Patrón | Etiqueta de fuente | Verificación |
|---|---|---|---|
| Agencia Tributaria | Consultas masivas no autorizadas | Aviso de la entidad (sede electrónica, no abierto por el editor) + según medios | Fechas 4–9 dic y reconocimiento 17-12-2026; no se cita número de consultas ni de personas; certificados «podrían haber sido sustraídos» |
| SEUR | Compromiso de terceros | Comunicado oficial enlazado; causa según medios | Aviso con actualización 12-12-2026; sin causa ni fecha del incidente en el aviso |
| Chollometro | Compromiso de terceros | Aviso recibido por correo (privado) | Sin URL pública; datos: usuario, correo, ID interno, hash de contraseña, en algunos casos fecha de registro; BayLDA |
| CD Eldense / LaLiga | Compromiso de terceros | Comunicado oficial enlazado en el informe de brechas | Enlace a `brechas-2026.html`; sin fechas nuevas |
| Renfe | Exposición de credenciales | Notificación oficial enlazada en el informe | Una línea; «podría» para contraseñas protegidas |
| Redsys | Exposición de datos financieros | Comunicado del 14-12-2026 recogido por prensa | 500.000 según Redsys; 2–3 millones según El Confidencial (sin enlace, se declara); sin operaciones fraudulentas identificadas al comunicar |
| Aena | Acceso a repositorios documentales | Comunicado oficial enlazado; datos de personas y matrículas según medios | Sin precisar documentos ni personas en el comunicado; datos concretos citados como de prensa |
| HM Hospitales | Exposición de datos especialmente sensibles | Aviso a pacientes (11-12) recogido por prensa | Publicación por terceros sin autorización; sin número de afectados; sin consecuencias asistenciales según la entidad |

Verificación técnica:

- `node scripts/test-public-site-pages.mjs` pasa con la lista de páginas,
  tarjetas, miniaturas y enlaces actualizados.
- Build público con el generador del sitio: incluye la página nueva, el SVG y
  los recursos rasterizados; las rutas locales resuelven.
- Enlaces internos: la portada de Actualidad, `brechas-2026.html` y los seis
  artículos apuntan a la página nueva.
- Las HTML tienen estructura válida básica (un `h1`, `lang`, `title`, `meta`).
