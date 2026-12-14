# Secciones de utilidad por público en la portada

## Objetivo

Reemplazar las tarjetas genéricas sobre lectura del informe por dos secciones
breves que expliquen por qué el desarrollo responsable importa a las personas
que usan webs y a las empresas que las ofrecen. El texto se dirige a personas
sin conocimientos técnicos y nombra el coste humano de la dejadez técnica.

## Ubicación y límites

- Las secciones aparecen en la portada, después del principio editorial y antes
  de los informes certificados.
- Se retira el bloque «Un informe que se puede leer» y sus tres tarjetas. Se
  conservan el hero, la banda de principio, los informes certificados, el CTA,
  la navegación y el pie.
- Los dos bloques no dependen de la URL consultada ni muestran datos del
  informe.
- No se cambia el análisis, las puntuaciones, los criterios, los informes, las
  certificaciones ni las rutas.
- No se añaden dependencias, fuentes externas, analítica, cookies, píxeles ni
  solicitudes automáticas a terceros. Los enlaces a fuentes oficiales solo
  generan una solicitud si la persona los abre.

## Contenido y orden

### «Te interesa si eres usuario»

El orden refleja gravedad para las personas, empezando por lo menos visible y
con consecuencias más serias:

1. **Privacidad y seguimiento.** Explicar que, cuando una web carga Analytics,
   transmite información de la visita al proveedor; Google describe usos de
   información recibida a través de sitios que integran sus servicios para
   prestar y mejorar servicios y medir publicidad. El detalle de ciertos usos
   depende de la configuración. Explicar que los muros de consentimiento o
   pago pueden presionar a la persona para aceptar seguimiento. No equiparar
   automáticamente transmitir datos con venderlos ni con una brecha de
   seguridad. Si se habla de socios, describir la lista y los fines que el
   aviso realmente comunica, sin inventar una cantidad.
2. **Seguridad y brechas.** La empresa responsable tiene la obligación de
   proteger los datos que recoge. Una brecha puede exponer información y
   facilitar suplantaciones o phishing personalizado; no atribuir el daño a la
   persona afectada.
3. **Accesibilidad.** Una barrera en controles, formularios o navegación puede
   impedir que una persona use el servicio o complete una tarea.
4. **Datos y batería.** Las páginas que transfieren más recursos consumen más
   datos; más trabajo de red y procesador puede gastar más batería. No atribuir
   una cifra o efecto idéntico a cada dispositivo.
5. **Tiempo y tareas.** Esperas, errores y bloqueos hacen perder tiempo,
   obligan a repetir pasos o impiden terminar una tarea. Nombra claramente que
   las personas cargan con las consecuencias de la mala calidad.

Cada punto usa una etiqueta corta y como máximo dos frases breves. El lenguaje
es firme y directo, sin convertir un efecto variable en una certeza universal.

### «Te interesa si eres empresa»

Esta sección solo trata incumplimientos legales concretos que puedan
comprobarse con la información y el comportamiento accesibles desde la web
pública. No incluye costes, ventas, reputación ni otros perjuicios comerciales.

Los ejemplos deben identificar conducta, artículo, clasificación, sanción y
organismo competente. Si se usa un precedente histórico, indicar la fecha y la
versión legal que aplicó; no presentarlo como sanción bajo una ley posterior:

- **Datos personales sin la información requerida al recogerlos:** artículo 13
  del RGPD; las infracciones de los artículos 12 a 22 están en el artículo
  83.5. La cuantía máxima es la mayor de 20 millones de euros o el 4 % del
  volumen de negocio total anual global del ejercicio financiero anterior,
  según la regla del artículo. La autoridad de protección de datos competente
  aplica la sanción.
- **Cookies o tecnologías no esenciales sin información y consentimiento
  válidos:** artículo 22.2 y artículos 38–39 de la LSSI. La instalación o uso
  sin los requisitos es infracción leve, con multa de hasta 30.000 euros; la
  reincidencia firme en el plazo legal puede elevar la calificación a grave y
  aplicar la escala correspondiente.
- **Accesibilidad:** usar un precedente real y documentado cuando no se haya
  definido un supuesto actual con ámbito, conducta, autoridad y sanción
  verificables. El ejemplo acordado es Vueling: resolución sancionadora de
  2020, confirmada por la Audiencia Nacional en 2024, por incumplir las
  condiciones de accesibilidad de su web. La resolución calificó la conducta
  como infracción grave conforme al artículo 95.3.e del RDL 1/2013 entonces
  vigente, impuso 90.000 euros y seis meses sin concurrir a ayudas oficiales;
  el informe citado encontró 4 de 38 requisitos cumplidos por completo. Dejar
  claro que es un precedente histórico bajo la norma de entonces y no atribuirlo
  a la Ley 11/2023 ni afirmar que el sitio actual siga igual.

Los textos son resúmenes para la portada, no una resolución legal ni una
predicción de la multa concreta. Cada cifra se atribuye solo al precepto y tipo
de infracción que la establece; los máximos de regímenes distintos no se
suman.

No se incluye una vía de denuncia o comunicación mientras no se haya
identificado y verificado un canal oficial aplicable al hecho descrito. No se
afirma que el informe del sitio sirva como prueba ni se describen pasos de
presentación.

## Presentación

- Mantener dos secciones reconocibles con los títulos indicados.
- Priorizar lectura rápida: titulares claros, párrafos cortos y orden explícito
  para lectores de pantalla y navegación secuencial.
- Usar HTML semántico y estilos SCSS; respetar contraste, foco visible, teclado,
  movimiento reducido y lectura en móvil.
- Las fuentes legales y técnicas serán enlaces textuales a páginas primarias;
  nunca se cargan automáticamente.

## Criterios de aceptación

1. La portada contiene las secciones «Te interesa si eres usuario» y «Te
   interesa si eres empresa» en la ubicación acordada.
2. El bloque genérico de tres tarjetas se ha retirado y permanecen los informes
   certificados y el CTA.
3. Los puntos para usuarios aparecen en el orden privacidad, seguridad,
   accesibilidad, datos/batería y tiempo/tareas, con textos breves y lenguaje
   llano que reconoce a las personas como titulares de derechos.
4. La sección de empresas solo nombra hechos legales concretos con evidencia
   publicada o observable; no añade daños empresariales abstractos ni acusa
   sin cubrir los elementos de la norma. Un precedente se identifica como
   histórico y no se atribuye a una ley posterior.
5. Cada referencia a una infracción y multa identifica su artículo,
   clasificación y cuantía aplicable sin presentar máximos como sanciones
   automáticas ni sumar escalas de leyes distintas.
6. La información sobre Analytics describe la transmisión y usos con precisión
   según las fuentes enlazadas; no llama «venta» a una transmisión sin pruebas
   de esa conducta concreta.
7. La portada no promete una vía de denuncia o anonimato sin identificar un
   canal oficial aplicable al hecho descrito.
8. No se añaden solicitudes automáticas, cookies, analítica, recursos externos
   ni dependencias.
9. En escritorio y móvil se conserva el orden de lectura, el foco visible, el
   contraste legible y la ausencia de desbordamiento horizontal.

## Fuentes primarias iniciales

- [RGPD (UE) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=es):
  artículos 13, 32 y 83.
- [LSSI, Ley 34/2002](https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758):
  artículos 22, 38, 39 y 43.
- [Guía de cookies de la AEPD](https://www.aepd.es/guias/guia-cookies.pdf).
- [CEPD: modelos de consentimiento o pago](https://www.edpb.europa.eu/news/edpb-consent-or-pay-models-should-offer-real-choice_en).
- [Google: uso de información de sitios que usan sus servicios](https://policies.google.com/technologies/partner-sites?hl=en-US).
- [Google Analytics: configuración de uso compartido de datos](https://support.google.com/analytics/answer/1011397?hl=en-EN).
- [AEPD: consecuencias de las brechas de datos](https://www.aepd.es/preguntas-frecuentes/2-tus-obligaciones-como-responsable-del-tratamiento/11-brechas-de-datos-personales/FAQ-0232-que-es-una-violacion-de-seguridad-de-los-datos-brecha-de-datos-personales).
- [Ministerio: resumen oficial de la sanción a Vueling](https://www.dsca.gob.es/sites/default/files/publicaciones/Boletin-Centro-Europeo-Consumidor-Espana-2-2024.pdf#page=9).
- [AccessibleEU: resolución confirmada por la Audiencia Nacional](https://accessible-eu-centre.ec.europa.eu/content-corner/news/vueling-airlines-fined-failing-make-their-website-accessible-2024-04-26_en).
