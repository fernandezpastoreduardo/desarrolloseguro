# Dictamen jurídico n.º 18 (22-12-2026): Consulta 13, textos de accesibilidad y rendimiento del informe V2

Fuente: respuesta del abogado pegada por el usuario (genuina). Prevalece sobre las propuestas provisionales y sobre decisiones previas del desarrollador (norma 32: «decidido por el abogado, sustituye a la decisión previa»). Reserva del abogado: no inspeccionó el código del motor, ni la lámina UI-0, ni recuperó íntegros los seis literales del dictamen n.º 9; los textos nuevos son redacciones autónomas consolidadas.

Marco: ambos bloques se presentan como mediciones técnicas de alcance limitado, no certificaciones. Se mantiene el criterio del dictamen n.º 9: hechos técnicos acreditados sin consecuencias jurídicas automáticas.

## A. Accesibilidad

- **A1 rótulo (sustituido):** «Comprobaciones de accesibilidad».
- **A2 nombres (lista cerrada):**
  - Idioma: «Declaración del idioma del documento» (WCAG 3.1.1)
  - Título: «Presencia del título de la página» (2.4.2)
  - Imágenes: «Alternativas textuales de las imágenes» (1.1.1)
  - Formularios: «Nombre accesible de los campos de formulario» (4.1.2). Si el motor solo comprueba la existencia de etiquetas, usar «Etiquetado de los campos de formulario».
  - Enlaces y botones: «Nombre accesible de enlaces y botones» (4.1.2)
  - Zoom: «Configuración del zoom de la página» (1.4.4)
  - Contraste fuera de esta versión. «Declaración del idioma» no presupone que sea correcto; «Presencia del título» no valora calidad; etc.
- **A3:** NO publicar la frase de «demás comprobaciones sin incidencia». Solo se muestran: incidencias confirmadas, comprobaciones no evaluadas, número de comprobaciones pendientes de revisión (cuando corresponda) y texto global. Sin filas favorables ni marcas de verificación.
- **A4 (aprobado con condiciones):** «En las comprobaciones evaluadas de este perfil no se ha publicado ninguna incidencia.» Solo si hay al menos una comprobación efectivamente evaluada. Pendientes/no evaluadas se representan como tales. Perfil no medido: solo «No medido» y su explicación. Sin iconografía de aprobación.
- **A5 (sustituido):** «Esta comprobación queda pendiente de revisión.» Recuento agregado: «1 comprobación pendiente de revisión» / «N comprobaciones pendientes de revisión». No se publican detalles del candidato ni se cuenta como incidencia. Efecto en puntuación: ninguno.
- **A6:** el perfil muestra solo identificación (móvil/escritorio), incidencias confirmadas, no evaluadas, pendientes, el literal A4 si procede y «No medido». El contexto jurídico/metodológico común se muestra una sola vez.
- **A7:** concordancia determinista de singular/plural (sustantivos, verbos, artículos, pronombres, adjetivos) en plantillas del motor, p. ej. «Se ha identificado 1 campo de formulario.» / «Se han identificado 2 campos de formulario.» Sin «campo(s)». Nada generado dinámicamente por IA ni calificativos nuevos.
- **A8:** «Estas comprobaciones son informativas y no modifican la puntuación de la Evaluación global.» Penalización 0, bonificación 0, sin tope, sin cuantías, sin nota específica de accesibilidad. Recomienda que las limitaciones exclusivas de este bloque NO provoquen por sí solas provisionalidad de la nota global ni suspensión del sello; su completitud se representa por separado.
- **A9:** «Observado el». Fecha = momento efectivo de la observación (no publicación/generación); con hora, indicar zona horaria; no mostrar la fecha de un intento fallido como medición realizada.
- **A10:** sin incidencia por `lang` inválido. Ausente, vacío o solo espacios = misma incidencia del dictamen 9; presente y no vacío = declaración localizada; inválido o no coincidente con el contenido = fuera de alcance. Literal complementario: «Se comprueba la presencia de una declaración de idioma, no la validez de su código ni su correspondencia con el contenido de la página.»
- **A11 (plegado parcial):**
  - Método: resumen visible; desarrollo técnico plegable.
  - Limitaciones: esenciales visibles; detalle plegable.
  - Alcance jurídico: siempre visible.
  - Revisión y rectificación: enlace siempre accesible; procedimiento detallado plegable.
  - Texto común: elementos esenciales siempre visibles.
  - Alcance de la página: siempre visible.
  - **Texto consolidado siempre visible:** «Análisis automatizado y limitado de la página de inicio en el estado observado, mediante seis comprobaciones relacionadas con las WCAG. No incluye revisión manual, evaluación del contraste, navegación por teclado ni análisis de otras páginas del sitio. No constituye una certificación de accesibilidad ni una valoración jurídica del sitio.» Seguido de la frase A8.
  - Título del plegable: «Metodología y alcance de las comprobaciones». Enlace: «Solicitar revisión o rectificación». El plegable puede estar cerrado, accesible por teclado y tecnologías de asistencia; lo indispensable no queda oculto solo dentro del desplegable.

## B. Rendimiento («Cuánto tarda en cargar», título admisible)

Texto global: «Mediciones realizadas en condiciones de prueba. Los resultados pueden variar según el dispositivo, la conexión y el contenido servido por la página.»

- B1: «Perfil móvil con condiciones simuladas de conexión y procesamiento.»
- B2: «Sin limitaciones adicionales de conexión ni de procesamiento aplicadas por la prueba.» (condicionado a describir fielmente la configuración)
- B3: «No se obtuvo una medición completa dentro del tiempo previsto para esta etapa.»
- B4: «No se pudo completar la medición en esta ocasión.»
- B5: «Tiempo hasta recibir el primer byte (TTFB)». Verificar que el valor publicado sea realmente TTFB.
- B6: «Puntuación técnica de rendimiento del perfil (0–100)», solo en el detalle técnico, con el texto asociado: «Esta puntuación corresponde a la medición técnica de rendimiento del perfil y no equivale a la Evaluación global de DesarrolloSeguro.» Sin el tratamiento visual de la Evaluación global (ni indicador destacado, ni sello, ni categorías de valoración). Si hay herramienta externa, puede indicarse nombre y versión.
- B7: «Móvil y escritorio, lado a lado»
- B8: «Detalle técnico: mediciones de rendimiento»
- B9: «Valores numéricos por perfil»
- B10: «Tiempos en milisegundos (ms), CLS sin unidad, datos transferidos en bytes y puntuación en una escala de 0 a 100. Cuando un valor no está disponible, se indica como Sin dato.» Condiciones: nulo nunca como cero; no disponible = «Sin dato»; conversión a segundos consistente; MB decimal (1 MB = 1.000.000 bytes; si fuera binaria, MiB); el redondeo no altera los valores originales internos. Nombres del contrato (transferBytes, score, null) solo en documentación interna.
- B11: «Las barras solo permiten comparar móvil y escritorio dentro de una misma medición. No son comparables entre mediciones diferentes.» Condiciones: misma escala y unidad por medición, origen en cero, sin umbrales visuales, si falta un valor de una métrica no se muestra su comparativa, se muestran los valores numéricos además de las barras, ausencia de dato nunca como barra de longitud cero; sin barras si solo hay un perfil medido.

## Estados
- Perfil no medido: «No medido» (ambos bloques). Comprobación sin completar: «No evaluada» (accesibilidad) / «Sin dato» (métrica de rendimiento). Candidato: «Pendiente de revisión». Un solo perfil medido: identificar el no medido (accesibilidad) / «Incompleto» (rendimiento). No confundir ausencia de incidencia publicada con ausencia de problemas en el sitio.

## Resolución
Bloque de accesibilidad: favorable. Solo incidencias confirmadas. Candidatos como incidencia: no autorizado. Peso en la puntuación: cero. Cuantías sancionadoras: no autorizadas. Plegado parcial autorizado. Rendimiento: favorable; puntuación técnica por perfil autorizada en el detalle técnico. Validación de códigos de idioma: fuera del MVP. Luna: no necesaria para estos bloques.

## Conflictos con decisiones previas del desarrollador (resueltos por el abogado, norma 32)
- Q3 F2 («todos visibles hasta dictamen») → sustituida por el plegado parcial de A11.
- «Nombre llano» de las comprobaciones, A1 y A5 provisionales → sustituidos por los literales de este dictamen.
- Q10 F2 (frase de peso cero) → aprobada con el literal A8.
- F1 Q4/Q6 y textos B1-B11 → sustituidos o ajustados por los literales anteriores.
