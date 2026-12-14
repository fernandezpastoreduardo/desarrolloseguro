# Vistas para personas y empresas

## Objetivo

Explicar por separado por qué importan la calidad, la ética y la responsabilidad
del software a quienes usan webs y a las organizaciones que las ofrecen. Son
vistas públicas independientes, no anclas ni bloques de una landing One Page.
La portada presenta el propósito y resume ambas rutas con enlaces a cada vista.

## Alcance

- Portada y vistas estáticas `/desarrollo-seguro/para-personas.html` y
  `/desarrollo-seguro/para-empresas.html`.
- Navegación común de todas las vistas estáticas: Inicio, Qué hacemos, Para
  personas, Para empresas y Actualidad, en ese orden. Las entradas de públicos
  llevan a sus páginas propias; no a fragmentos de la portada.
- No se cambia `/app/`, auditorías, informes, rúbricas, puntuaciones, APIs,
  certificaciones ni persistencia.
- No se modifican los estilos ni assets existentes aprobados. Se reutilizan los
  patrones editoriales existentes; las hojas de estilo solo pueden escribirse
  en SCSS.
- Cada vista de público incluye una fotografía editorial local en su hero,
  coherente con la luz natural, paleta cálida y fotografía humana de la home.
  Conservar JPEG como fallback y servir WebP cuando esté disponible; declarar
  dimensiones, texto alternativo y carga adecuada.
- Sin dependencias ni solicitudes automáticas a fuentes externas. Los enlaces a
  fuentes solo se consultan si la persona los abre.

## Filosofía compartida

- El software afecta a derechos, tiempo, autonomía y recursos de las personas.
  Las personas usuarias no deben cargar con el coste de la dejadez técnica.
- Seguridad, privacidad, transparencia, accesibilidad, cumplimiento legal y
  rendimiento forman parte de la calidad ética del software.
- Describe impactos concretos y proporcionales a la evidencia. No exageres un
  efecto variable, no atribuyas un daño no demostrado y no diluyas una
  infracción legal acreditada.
- El analizador público observa solo el alcance que declara. No se presenta
  como auditoría integral, certificación universal ni garantía.
- Desarrollo Seguro también ofrece análisis profundos, adecuación de software
  existente y desarrollo desde cero con esos principios. No inventes precios,
  plazos, procesos de contratación ni garantías.

## Vista "Para personas"

Debe explicar en lenguaje llano, con apartados legibles y contenido propio:

1. **Privacidad y seguimiento.** Una web puede transmitir datos de la visita a
   proveedores cuando carga sus servicios. Describe los fines y destinatarios
   según lo que la política observada comunique; no equipares transmisión,
   venta de datos y brecha. Explica que los muros de consentimiento o pago
   pueden presionar la elección.
2. **Seguridad y brechas.** Quien recoge datos debe protegerlos. Una brecha
   puede exponer información y facilitar suplantaciones o phishing dirigido;
   no responsabilices a quien sufre el incidente.
3. **Accesibilidad.** Una barrera en controles, formularios o navegación puede
   impedir usar un servicio o completar una tarea.
4. **Datos y batería.** Las transferencias y el trabajo de red o procesador
   pueden consumir más datos y batería. No atribuyas el mismo efecto a todo
   dispositivo ni publiques cifras sin evidencia.
5. **Tiempo y tareas.** Esperas, errores y bloqueos hacen perder tiempo,
   obligan a repetir pasos o impiden terminar una tarea.

Cada apartado incluye un título específico, explicación concreta y, cuando
ayude a la comprensión, un ejemplo cotidiano. Mantén los límites y matices de
la evidencia. Conecta estas consecuencias con la utilidad de comprender el
informe y poder pedir software que respete mejor a las personas.

## Vista "Para empresas"

Explica la responsabilidad de ofrecer software seguro, transparente, privado,
accesible, legal y eficiente, y cómo Desarrollo Seguro puede ayudar a revisar
una web, ecommerce o aplicación web, adecuar una solución existente o
desarrollar una desde cero. Evita promesas comerciales no acordadas.

La sección de consecuencias legales se limita a conductas verificables. Para
cada caso identifica conducta, precepto, clasificación, sanción prevista y
organismo competente; separa la sanción prevista de cualquier sanción real.
Los máximos legales no son predicciones y no se suman entre regímenes:

- **Información sobre datos personales:** RGPD, artículos 13 y 83.5. La
  sanción máxima aplicable es la mayor entre 20 millones de euros y el 4 % del
  volumen de negocio anual global del ejercicio anterior, según corresponda;
  la aplica la autoridad de protección de datos competente.
- **Cookies no esenciales sin información y consentimiento válidos:** LSSI,
  artículos 22.2, 38 y 39. La infracción inicial se clasifica como leve y
  puede sancionarse hasta con 30.000 euros; la reincidencia firme en el plazo
  legal puede agravar la clasificación y la cuantía.
- **Accesibilidad, precedente histórico:** resolución de 2020 contra Vueling,
  confirmada por la Audiencia Nacional en 2024, bajo el artículo 95.3.e del
  RDL 1/2013 entonces vigente: infracción grave, multa de 90.000 euros y seis
  meses sin concurrir a ayudas oficiales. El informe del procedimiento
  encontró 4 de 38 requisitos cumplidos por completo. Identifícalo como
  precedente histórico; no lo atribuyas a la Ley 11/2023 ni afirmes que la web
  actual siga en el mismo estado.

Los ejemplos son informativos, no una resolución legal ni una predicción de
sanción. No afirmes que el analizador constituye prueba suficiente ni añadas
vías de denuncia sin identificar un canal oficial aplicable.

Fuentes públicas enlazadas junto a las afirmaciones:

- [RGPD (UE) 2016/679, EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj/spa).
- [LSSI consolidada, BOE](https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758).
- [Resumen oficial del caso Vueling, Ministerio de Derechos Sociales](https://www.dsca.gob.es/sites/default/files/publicaciones/Boletin-Centro-Europeo-Consumidor-Espana-2-2024.pdf#page=9).

## Navegación y presentación

- Las páginas tienen rutas estables, H1 propio, contenido desarrollado,
  enlaces internos pertinentes y retorno fácil a Inicio y Qué hacemos.
- El hero de cada página usa una fotografía propia que comunica la audiencia
  sin estereotipos, sin texto ni marcas visibles en la imagen y sin sustituir
  la información desarrollada debajo.
- No se duplican como secciones completas dentro de Inicio. La portada puede
  mostrar una presentación breve de cada público y un enlace descriptivo a su
  página independiente.
- El mismo menú aparece en escritorio y móvil en todas las páginas estáticas;
  la vista activa se marca con `aria-current="page"`.
- Se conserva lectura semántica, foco visible, teclado y adaptación móvil.

## Criterios de aceptación

1. Para personas y Para empresas son páginas estáticas independientes, cada
   una con contenido desarrollado y enlaces de navegación propios.
2. Ningún enlace de menú a esas páginas usa fragmentos de la portada.
3. La portada explica de forma breve ambas rutas y permite entrar a cada una,
   sin sustituir el contenido propio de esas páginas.
4. La vista Para personas cubre los cinco impactos en el orden especificado,
   con lenguaje claro y efectos proporcionados.
5. La vista Para empresas explica responsabilidad, servicios y los ejemplos
   legales documentados con sus matices, fuentes y autoridades.
6. Las trece páginas estáticas existentes y las dos nuevas comparten los cinco
   destinos, etiquetas y orden de navegación. `/app/` no se modifica.
7. El build público incluye ambas rutas nuevas; los recursos permanecen locales.
8. No se añaden dependencias, solicitudes automáticas, seguimiento ni cookies.
