> Registrado el 2026-12-21. Texto del abogado (dictamen #11) copiado sin modificaciones; las decisiones que sustituye constan en las especificaciones afectadas.

# Dictamen jurídico #11: localización de la política de cookies y tratamiento de las declaraciones del sitio web

Fecha de recepción: 2026-12-21. Emisor: el abogado del desarrollador. Ámbito: España y Unión Europea. Objeto: criterios jurídicos, probatorios y de publicación aplicables al motor de auditoría pública V2 de DesarrolloSeguro.

## 1. Ausencia de una política de cookies localizable

### Consideración jurídica

La ausencia de una política de cookies localizable puede constituir un hallazgo relevante en materia de transparencia, pero no constituye por sí misma una infracción legal acreditada.

La legislación no exige necesariamente la existencia de una página independiente denominada «Política de cookies». Lo que exige es que el usuario reciba información clara, completa y accesible sobre la utilización de las tecnologías sujetas a la obligación de consentimiento.

Esta información puede encontrarse en una página específica, en la política de privacidad, en el propio gestor de consentimiento (CMP) o mediante un sistema de información por capas.

Por tanto, el motor debe evaluar la disponibilidad de la información y no exclusivamente la existencia de un documento con una denominación determinada.

La propia guía de la AEPD contempla diferentes mecanismos para facilitar esta información, siempre que resulte suficientemente visible y accesible.

### Preceptos aplicables

| Norma | Precepto | Aplicación |
|---|---|---|
| LSSI | Art. 22.2 | Obligación de información clara y completa sobre las tecnologías no exentas. |
| LSSI | Art. 38.4.g | Tipificación ordinaria como infracción leve. |
| LSSI | Art. 39.1.c | Régimen sancionador. |
| LSSI | Art. 43.1 | Competencia sancionadora de la AEPD. |
| RGPD | Arts. 12 y 13 | Transparencia e información cuando exista tratamiento de datos personales. |
| RGPD | Art. 5.1.a | Principio de licitud, lealtad y transparencia. |

La fundamentación jurídica principal debe ser el artículo 22.2 de la LSSI. La aplicación del RGPD queda condicionada a la acreditación de un tratamiento de datos personales y de las correspondientes deficiencias informativas.

### Gravedad y cuantía

Se recomienda diferenciar los siguientes escenarios:

| Escenario | Severidad interna propuesta | Cuantía publicable |
|---|---|---|
| No se localiza una política y únicamente se detectan cookies exentas | Sin penalización | No procede |
| No se localiza una política y existen tecnologías de finalidad desconocida | Informativa | No procede |
| Se detectan cookies no exentas y no se localiza información suficiente | Moderada, como candidato a incumplimiento | No asignar automáticamente |
| Se acredita el incumplimiento del deber de información sobre cookies no exentas | Grave | Hasta 30.000 € |
| No existe una página independiente, pero la información se facilita adecuadamente por otros medios | Sin penalización | No procede |

La cuantía de hasta 30.000 euros corresponde a la tipificación administrativa ordinaria como infracción leve de la LSSI, no a una estimación de la sanción efectiva.

No recomiendo asignar un tope de puntuación automático por la mera ausencia de una política localizable.

Cuando el incumplimiento del deber de información esté suficientemente acreditado, propongo un tope de 50/100. Si concurre con la regla A u otra regla relativa al consentimiento sobre las mismas tecnologías, deberá evitarse la duplicidad de penalizaciones y de cuantías sancionadoras.

### Texto publicable: hallazgo no concluyente

**Información sobre cookies no localizada**

Durante la auditoría automatizada se ha detectado el uso de tecnologías sujetas a la obligación de obtener el consentimiento del usuario, sin que se haya localizado información suficiente sobre su utilización en los elementos examinados.

El artículo 22.2 de la Ley 34/2002 (LSSI) establece la obligación de facilitar información clara y completa sobre la utilización de estas tecnologías.

Este resultado identifica una posible deficiencia de transparencia, pero no acredita por sí mismo la inexistencia de dicha información ni constituye una determinación de infracción administrativa.

Este hallazgo puede publicarse como candidato a incumplimiento, pero no como infracción acreditada exclusivamente a partir de una búsqueda automatizada infructuosa.

## 2. Validez jurídica del resultado «No aplica»

La expresión «No aplica» es jurídicamente aceptable como estado de una comprobación, siempre que se delimite su alcance y se explique el motivo por el que no resulta aplicable.

No debe utilizarse como equivalente a:

* El sitio web cumple íntegramente la normativa.
* El sitio web no utiliza cookies.
* El sitio web no realiza tratamientos de datos personales.
* El sitio web está exento de todas las obligaciones de información.
* No se ha podido determinar la finalidad de las tecnologías detectadas.

La excepción contemplada en el artículo 22.2 de la LSSI se refiere a tecnologías necesarias para transmitir una comunicación o prestar un servicio expresamente solicitado por el usuario.

### Texto publicable recomendado

**No aplica**

Durante la sesión de navegación analizada no se han identificado tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento previo del usuario.

Por este motivo, esta comprobación específica no resulta aplicable a las tecnologías identificadas durante la auditoría.

Este resultado no acredita la inexistencia de dichas tecnologías en otras páginas, funcionalidades o condiciones de navegación, ni implica una declaración de cumplimiento general de la normativa de protección de datos.

### Condiciones de aplicación

| Resultado técnico | Estado |
|---|---|
| No se detectan tecnologías de almacenamiento o acceso | not_applicable |
| Todas las tecnologías detectadas se han identificado justificadamente como exentas | not_applicable |
| Se detectan tecnologías cuya finalidad no puede determinarse | indeterminate |
| Se detectan tecnologías no exentas | applicable |
| La auditoría no ha podido completarse correctamente | indeterminate |

La ausencia de evidencias no debe transformarse automáticamente en una declaración de cumplimiento.

Asimismo, el estado not_applicable no debería otorgar puntos positivos adicionales. La comprobación debe excluirse del cálculo correspondiente, sin premiar ni penalizar al sitio por una obligación que no resulta aplicable dentro del alcance observado.

## 3. Validez de la expresión «Según la política del sitio»

### Consideración jurídica

La expresión «Según la política del sitio» es publicable y jurídicamente adecuada, siempre que se utilice para atribuir una declaración a su fuente documental y no para presentar dicha declaración como un hecho técnicamente verificado.

Esta distinción es especialmente importante cuando se evalúa la finalidad de una cookie, su duración, su clasificación o su supuesta necesidad técnica.

El hecho de que el titular de un sitio web declare que una cookie es necesaria no determina automáticamente su exención legal.

La exención depende de su finalidad efectiva y de su necesidad para prestar el servicio solicitado, conforme al artículo 22.2 de la LSSI.

### Encuadres publicables

| Expresión | Dictamen |
|---|---|
| «Según la política de cookies del sitio…» | Aceptable |
| «El sitio declara que esta cookie tiene una finalidad técnica» | Aceptable |
| «La finalidad declarada por el sitio es…» | Aceptable |
| «Esta cookie es técnica según su política» | Desaconsejada por posible ambigüedad |
| «Esta cookie está legalmente exenta según la política» | No aceptable como conclusión jurídica |
| «La finalidad declarada no ha podido verificarse técnicamente» | Aceptable |
| «Se ha detectado una discrepancia entre la información publicada y el comportamiento observado» | Aceptable si existe evidencia suficiente |

### Texto publicable recomendado

**Información declarada por el sitio web**

La finalidad y clasificación indicadas proceden de la información publicada por el titular del sitio web en la documentación localizada durante la auditoría.

Dicha información se reproduce como declaración del titular y no constituye una verificación independiente de la finalidad efectiva de las tecnologías identificadas ni de su posible exención de la obligación de obtener el consentimiento del usuario.

### Cuando exista una contradicción acreditada

**Discrepancia entre la información declarada y el comportamiento observado**

Durante la auditoría se ha identificado una discrepancia entre la información publicada por el sitio web sobre una tecnología de almacenamiento o acceso a información del terminal y su comportamiento técnico observado.

Esta discrepancia puede resultar relevante para evaluar el cumplimiento de las obligaciones de información establecidas en el artículo 22.2 de la LSSI.

La valoración se limita a las evidencias obtenidas durante la sesión analizada y no constituye una determinación administrativa de infracción.

La discrepancia podrá elevarse a incumplimiento acreditado únicamente cuando las evidencias permitan establecer de manera suficientemente objetiva que la información facilitada es incorrecta o insuficiente respecto a una obligación legal concreta.

## 4. Condiciones para el reconocimiento documental y visual mediante Luna

La intervención de Luna resulta adecuada para localizar, interpretar y extraer información de las políticas del sitio web, pero debe mantenerse una separación estricta entre la información declarada y los hechos técnicamente observados.

### Requisitos probatorios mínimos

| Requisito | Obligatorio |
|---|---|
| Inspección del DOM renderizado | Sí |
| Inspección de enlaces del encabezado y pie de página | Sí |
| Inspección del CMP y sus capas informativas | Sí, cuando exista |
| Búsqueda de denominaciones alternativas e idiomas | Sí |
| Inspección de secciones sobre cookies dentro de otras políticas | Sí |
| Comprobación de enlaces rotos o inaccesibles | Sí |
| Registro de la URL de origen de cada declaración | Sí |
| Conservación del fragmento documental original | Sí |
| Registro de fecha y hora de obtención | Sí |
| Separación entre declaración y evidencia técnica | Sí |
| Reconocimiento visual asistido por IA | Complementario |

Luna deberá abstenerse de completar información ausente mediante inferencias, conocimiento previo o suposiciones sobre el funcionamiento habitual de una tecnología.

Tampoco podrá considerar que una cookie es legalmente exenta por el mero hecho de que el sitio la incluya en la categoría de cookies necesarias.

### Modelo de separación de evidencias

Se recomienda mantener cuatro dimensiones independientes:

| Dimensión | Fuente |
|---|---|
| declaredPurpose | Finalidad declarada por el titular. |
| observedBehavior | Comportamiento técnicamente observado. |
| verifiedPurpose | Finalidad suficientemente acreditada mediante evidencias. |
| legalClassification | Clasificación derivada de criterios jurídicos predefinidos. |

La clasificación jurídica deberá realizarse mediante reglas controladas por el motor, no mediante una decisión autónoma del modelo de lenguaje.

Si el documento contiene información contradictoria, ambigua, inaccesible o susceptible de varias interpretaciones, deberá utilizarse el estado indeterminate.

## 5. Resolución final para implementación

| Parámetro | Dictamen |
|---|---|
| Ausencia de política localizable | Hallazgo publicable condicionado |
| Infracción automática por ausencia de política | No |
| Precepto principal | Art. 22.2 LSSI |
| Tipificación ordinaria, si se acredita | Art. 38.4.g LSSI |
| Cuantía máxima, si se acredita | 30.000 € |
| Organismo competente | AEPD |
| Severidad por ausencia de información localizable | Moderada, como candidato |
| Severidad por incumplimiento acreditado | Grave |
| Tope por mera ausencia de política | Ninguno |
| Tope por incumplimiento acreditado | 50/100 |
| Duplicidad sancionadora con regla A | No automática |
| Duplicidad de penalización | No, cuando coincidan los hechos |
| Estado «No aplica» | Aceptado con delimitación |
| Encuadre «Según la política del sitio» | Aceptado como atribución documental |
| Clasificación basada exclusivamente en la política | No admitida |
| Reconocimiento mediante Luna | Complementario y sujeto a evidencias |

## Referencias normativas

* Ley 34/2002, LSSI.
* Reglamento General de Protección de Datos.
* Ley Orgánica 3/2018, LOPDGDD.
* Guía sobre el uso de las cookies de la AEPD, especialmente los apartados 3.1.1 y 3.1.2.

Consideración final: resulta jurídicamente defendible publicar tanto la ausencia de información localizable como las declaraciones efectuadas por el titular del sitio, siempre que DesarrolloSeguro mantenga una separación inequívoca entre tres categorías: lo declarado, lo observado y lo acreditado. Esta separación permite ofrecer información relevante al usuario sin atribuir al titular incumplimientos que el motor no está en condiciones de demostrar.

Limitaciones del dictamen: no se han facilitado los textos literales actualmente implementados de «No aplica» y «Según la política del sitio», por lo que se valida su planteamiento conceptual y se proponen redacciones sustitutivas. Las severidades internas, los estados y los topes de puntuación son propuestas metodológicas, no exigencias legales.
