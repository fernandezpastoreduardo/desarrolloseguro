# Dictamen jurídico n.º 13. Textos publicables, reconocimiento de controles, conservación de evidencias y alcance de las comprobaciones

Fecha de recepción: 2026-12-21. Respuesta a la consulta 9. Ámbito: España y Unión Europea. Destinatario: DesarrolloSeguro.

Objeto: resolver las cuestiones pendientes de los dictámenes n.º 10, 11 y 12 relativas a la integración de los módulos de auditoría pública V2 y establecer las condiciones jurídicas para su conexión al informe y posterior despliegue.

Mantiene como principio rector la separación entre información declarada, comportamiento observado, hechos acreditados y circunstancias indeterminadas. Las limitaciones del procedimiento automatizado no deberán convertirse en incumplimientos imputables al titular del sitio web.

## 1. Textos pendientes de aprobación

### 1.a. Lista cerrada de omisiones informativas

Dictamen: favorable a una lista cerrada de omisiones, condicionada a la acreditación de cada una y a su exigibilidad en el supuesto analizado. El art. 22.2 LSSI establece la obligación de proporcionar información clara y completa; la guía de la AEPD desarrolla su contenido y accesibilidad. Vocabulario cerrado que sustituye al marcador [información concreta omitida]:

| Identificador | Texto literal publicable |
|---|---|
| purpose | La finalidad de las tecnologías utilizadas. |
| duration | El periodo durante el cual permanecen activas las cookies. |
| publisher_identity | La identidad del editor del sitio web responsable de la utilización de las tecnologías. |
| third_party_identity | La identidad de los terceros que utilizan las tecnologías, cuando corresponda. |
| third_party_use | La información sobre si las tecnologías son utilizadas por el editor o por terceros. |
| reject_mechanism | La información sobre cómo rechazar las tecnologías sujetas a consentimiento. |
| withdraw_mechanism | La información sobre cómo retirar el consentimiento previamente otorgado. |
| manage_mechanism | La información sobre cómo gestionar las preferencias de consentimiento. |
| international_transfers | La información exigible sobre las transferencias internacionales de datos personales asociadas a su utilización. |
| automated_decisions | La información exigible sobre decisiones automatizadas, incluida la elaboración de perfiles, cuando concurran los requisitos legales correspondientes. |

Condiciones de activación (no todas las omisiones tienen el mismo fundamento ni son exigibles en todos los supuestos):

| Omisión | Condición de acreditación | Fundamento |
|---|---|---|
| Finalidad | Tecnología no exenta identificada y finalidad no informada suficientemente | Art. 22.2 LSSI |
| Duración | Información sobre duración inexistente o insuficiente | Art. 22.2 LSSI y doctrina del TJUE |
| Identidad del editor | No identificable mediante la información accesible pertinente | Art. 22.2 LSSI; art. 10 LSSI, cuando corresponda |
| Identidad y utilización por terceros | Participación de terceros suficientemente acreditada | Art. 22.2 LSSI |
| Rechazo y gestión | Información exigible no facilitada | Art. 22.2 LSSI y criterios AEPD |
| Retirada | Consentimiento aplicable y ausencia de información sobre su retirada | Art. 22.2 LSSI; art. 7.3 RGPD, cuando resulte aplicable |
| Transferencias internacionales | Tratamiento de datos personales y transferencias suficientemente acreditados | Arts. 13.1.f y 14.1.f RGPD |
| Decisiones automatizadas | Concurrencia de los requisitos de los arts. 13, 14 y 22 RGPD | Arts. 13.2.f, 14.2.g y 22 RGPD |

Las dos últimas categorías deben permanecer desactivadas mientras el motor no pueda acreditar sus presupuestos específicos y no se incorporan automáticamente al hallazgo sancionador de la LSSI. Tampoco debe confundirse la ausencia de información sobre cómo rechazar o retirar el consentimiento con la inexistencia efectiva de esos mecanismos: son hechos diferentes que requieren evidencias distintas.

Texto definitivo para el informe:

> **Información insuficiente sobre tecnologías sujetas a consentimiento**
>
> Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.
>
> Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:
>
> [Lista de omisiones acreditadas]
>
> Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico.
>
> Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.
>
> Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.

Resolución para el motor: solo omisiones del vocabulario aprobado y suficientemente acreditadas; no se exige necesariamente individualizar cada cookie cuando la información agrupada sea jurídicamente suficiente; no se multiplica la cuantía por el número de omisiones; se mantiene el tope 50/100; si no puede identificarse una omisión concreta, se mantiene el candidato moderado sin penalización.

### 1.b. Documentos localizados, pero no leídos

Dictamen: favorable a textos diferenciados según la causa. Todos tienen carácter informativo, sin penalización ni cuantía sancionadora, y determinan una comprobación documental incompleta.

**Tiempo máximo de procesamiento superado**

> Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. No obstante, no ha sido posible completar su lectura dentro del tiempo máximo establecido por el procedimiento de auditoría.
>
> La comprobación de sus obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

**Límite de peticiones superado**

> Se ha localizado información potencialmente relacionada con la utilización de cookies del sitio web. No obstante, su comprobación no ha podido completarse dentro del límite de peticiones establecido por el procedimiento de auditoría.
>
> Este resultado responde a una limitación del alcance de la comprobación y no acredita por sí mismo un incumplimiento normativo.

**Documento de tamaño superior al límite establecido**

> Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web cuyo tamaño supera el límite de procesamiento establecido por el procedimiento de auditoría.
>
> No ha sido posible examinar íntegramente su contenido. Este resultado no acredita por sí mismo un incumplimiento normativo.

**Documento no disponible por error de red**

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Sin embargo, un error de comunicación ha impedido acceder a su contenido durante la auditoría.
>
> No se ha podido determinar si la información facilitada resulta suficiente. Este resultado no acredita por sí mismo un incumplimiento normativo.

**Acceso restringido**

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría, su acceso ha quedado restringido en las condiciones de navegación utilizadas.
>
> No ha sido posible examinar su contenido ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.

Resolución consolidada:

| Estado propuesto | Penalización | Completitud |
|---|---|---|
| timeout | 0 | Incompleta |
| request_limit | 0 | Incompleta |
| document_too_large | 0 | Incompleta |
| network_error | 0 | Incompleta |
| access_restricted | 0 | Incompleta |
| unsupported_format | 0 | Incompleta |

La expresión «acceso restringido por el sitio» solo se utilizará cuando exista evidencia suficiente para atribuir la restricción al propio sitio o a su infraestructura; en caso contrario, se usa el texto neutro aprobado.

### 1.c. Atribución de finalidades en las filas de una tabla

Dictamen: no es necesario reproducir el descargo completo en cada fila; basta una denominación inequívoca que distinga las finalidades declaradas de las verificadas técnicamente.

| Ubicación | Texto aprobado |
|---|---|
| Encabezado de columna | Finalidad declarada por el sitio |
| Atribución individual | Según la política de cookies del sitio: [finalidad]. |
| Estado de verificación | Finalidad no verificada independientemente. |
| Fuente | Documento informativo del sitio web. |

Cuando la información proceda de una política de privacidad, del CMP o de otro documento, se usa la denominación correspondiente o la expresión genérica «Según la información publicada por el sitio». Se recomienda un único descargo visible asociado a la tabla:

> Las finalidades identificadas como declaradas proceden de la información publicada por el titular del sitio web. Su inclusión no implica que DesarrolloSeguro haya verificado independientemente su finalidad efectiva ni su clasificación jurídica.

No deberá presentarse una finalidad declarada y otra acreditada con una apariencia visual que impida distinguir su diferente naturaleza probatoria.

### 1.d. Variante «sin acción afirmativa de consentimiento»

Dictamen: favorable a publicar exclusivamente la variante específica, siempre que sea autónoma y conserve las reservas del texto general. No es necesario publicar ambos textos cuando describen la misma tecnología y las mismas circunstancias. Debe incorporar la atribución documental y la falta de verificación independiente.

Texto sustitutivo definitivo:

> Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada].
>
> Su presencia ha sido detectada durante la sesión analizada sin que se haya registrado una acción afirmativa de consentimiento previa a su instalación.
>
> La finalidad declarada constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI. No obstante, no se ha podido verificar independientemente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.
>
> Este resultado no acredita por sí mismo un incumplimiento normativo.

La referencia a la ausencia de consentimiento previo exige una secuencia temporal suficientemente acreditada: la mera presencia de una cookie en una captura final del almacenamiento no basta para establecer cuándo fue instalada. Se mantiene su condición de candidato, sin penalización ni cuantía sancionadora.

### 1.e. Prevalencia de la redacción del dictamen n.º 12

Dictamen: favorable. Se ratifica el siguiente texto:

> **Discrepancia entre la información declarada y el comportamiento acreditado**
>
> La información publicada por el titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. No obstante, las evidencias obtenidas durante la auditoría permiten acreditar un comportamiento asociado a una finalidad no exenta de la obligación de obtener el consentimiento.
>
> La información facilitada al usuario resulta incompatible con el comportamiento acreditado de la tecnología, lo que constituye una deficiencia del deber de información establecido en el artículo 22.2 de la LSSI.

Este texto no deberá activarse mediante una simple coincidencia de nombre y dominio con el catálogo, salvo que existan evidencias adicionales suficientes para acreditar la finalidad efectiva y la contradicción informativa.

## 2. Vocabulario de los controles de consentimiento

El reconocimiento de un control debe atender a su función, contexto y significado, no exclusivamente a su denominación. Identificar un botón de aceptación tampoco acredita la validez jurídica del consentimiento que pudiera obtenerse. Fundamento: art. 22.2 LSSI; arts. 4.11 y 7 y considerando 32 RGPD.

### 2.a. Vocabulario de aceptación

| Texto | Clasificación | Condición |
|---|---|---|
| Aceptar | accept | Contexto de consentimiento |
| Aceptar todo | accept | Contexto de consentimiento |
| Aceptar y continuar | accept | Contexto de consentimiento |
| I accept | accept | Contexto de consentimiento |
| Accept all | accept | Contexto de consentimiento |
| Allow all | accept | Contexto de consentimiento |
| Permitir todas | accept | Contexto de consentimiento |
| Consentir | accept | Contexto de consentimiento |
| De acuerdo | ambiguous | Requiere corroboración contextual |
| Entendido | informational | Por defecto |
| OK | ambiguous | Requiere corroboración contextual |
| Cerrar | dismiss | Por defecto |
| Continuar navegando | informational | No acredita consentimiento válido |

Se admiten «Aceptar y continuar», «I accept» y «Allow all» como controles de aceptación cuando estén vinculados inequívocamente a la gestión del consentimiento. «De acuerdo» no se incorpora como sinónimo incondicional: puede ser aceptación o mera confirmación de lectura. Si Luna identifica un texto ambiguo, examina la información inmediatamente asociada al control y su contexto funcional; si no puede resolver la ambigüedad, devuelve indeterminado. No se autoriza al motor a pulsar un control ambiguo para comprobar si produce una aceptación, porque alteraría las condiciones de la sesión de auditoría.

### 2.b. Vocabulario de configuración

| Texto | Clasificación |
|---|---|
| Configurar | configure |
| Configurar cookies | configure |
| Personalizar | configure |
| Gestionar cookies | configure |
| Gestionar consentimiento | configure |
| Ajustes | configure |
| Settings | configure |
| Preferencias | configure |
| Cookie settings | configure |
| Manage preferences | configure |
| Customize | configure |
| Privacy settings | configure |

Se admiten todos los términos propuestos, siempre que su contexto permita relacionarlos con la gestión del consentimiento. Un botón «Ajustes» de un reproductor multimedia no se contabiliza. La presencia de un enlace a una política de cookies tampoco se contabiliza automáticamente como control de configuración.

### 2.c. Guardar preferencias

Constituye un control de confirmación de preferencias, diferenciado de aceptación general, rechazo general y acceso a configuración. Se incorpora el identificador `save_preferences`.

| Circunstancia | Interpretación |
|---|---|
| Todas las categorías opcionales desactivadas | Confirmación potencial de rechazo |
| Algunas categorías seleccionadas expresamente | Confirmación potencial de consentimiento parcial |
| Todas las categorías seleccionadas expresamente | Confirmación potencial de consentimiento general |
| Categorías opcionales activadas por defecto | No permite acreditar consentimiento válido |
| Estado de las categorías desconocido | Resultado indeterminado |
| Preferencias ajenas a las cookies | No constituye control de consentimiento |

Su existencia permite identificar un mecanismo de gestión del consentimiento, pero no acredita que cumpla las exigencias legales. A efectos de la regla de ausencia de aviso, un mecanismo visible de selección y confirmación de preferencias se considera un mecanismo de consentimiento presente, aunque no contenga literalmente «Aceptar», «Rechazar» o «Configurar».

## 3. Conservación y enmascarado de evidencias

### 3.a. Conservación después de resolverse una reclamación

Dictamen: régimen de conservación excepcional que suspenda la eliminación ordinaria mientras subsista una necesidad probatoria justificada. Debe distinguirse entre reclamación interna, administrativa, procedimiento judicial y controversia contractual. El cierre de una reclamación interna no implica la extinción de posibles acciones posteriores.

| Circunstancia | Conservación |
|---|---|
| Reclamación recibida y pendiente | Suspender eliminación |
| Reclamación interna resuelta | Revisar necesidad de conservación y posibles acciones posteriores |
| Procedimiento administrativo pendiente | Hasta su resolución firme y finalización de los plazos relevantes |
| Procedimiento judicial pendiente | Hasta su terminación firme y, cuando proceda, ejecución |
| Acuerdo extrajudicial | Según obligaciones derivadas del acuerdo y posibles acciones posteriores |
| Inexistencia de necesidad probatoria adicional | Reanudar régimen ordinario de eliminación |

Plazos internos de referencia:

| Evidencia | Plazo ordinario |
|---|---|
| Evidencia sin hallazgo relevante | 30 días |
| Candidato publicado | Mientras esté publicado y 12 meses adicionales |
| Incumplimiento acreditado publicado | Mientras esté publicado y 36 meses adicionales |
| Evidencia afectada por reclamación | Conservación excepcional hasta revisión jurídica de su eliminación |

No se recomienda establecer automáticamente otros 12 o 36 meses desde la resolución de cualquier reclamación. La fecha de eliminación es la posterior entre el vencimiento ordinario y el vencimiento de la conservación excepcional debidamente justificada.

Regla de implementación: la evidencia afectada por una reclamación dispone de un estado equivalente a `legal_hold`. Este estado no podrá levantarse automáticamente por el mero transcurso del plazo ordinario ni por el cierre de una incidencia en el sistema. La conservación excepcional se revisa periódicamente, por ejemplo cada seis meses, para evitar una retención indefinida injustificada. Fundamento: arts. 5.1.c, 5.1.e, 6.1.f y 17.3.e RGPD, cuando las evidencias contengan datos personales. Los 36 meses del dictamen anterior no garantizan cubrir todas las acciones civiles posibles.

### 3.b. Cómputo de meses y fechas inexistentes

Dictamen: favorable. Coincide con el art. 5.1 del Código Civil: plazos en meses o años de fecha a fecha y, si no existe día equivalente en el mes de vencimiento, se usa su último día.

| Fecha inicial | Plazo | Vencimiento |
|---|---|---|
| 29/02/2028 | 12 meses | 28/02/2029 |
| 29/02/2028 | 36 meses | 28/02/2031 |
| 31/01/2027 | 1 mes | 28/02/2027 |
| 31/03/2027 | 1 mes | 30/04/2027 |
| 31/12/2026 | 36 meses | 31/12/2029 |

Se conserva la fecha de origen y se calcula directamente el vencimiento del número total de meses, evitando sumas mensuales sucesivas que produzcan desplazamientos acumulativos. Debe definirse una zona horaria coherente y documentada para el cálculo y la ejecución de la eliminación. Se aprueba para los plazos internos, sin perjuicio de reglas especiales de determinados procedimientos.

### 3.c. Enmascarado de fragmentos y cálculo del hash

Dictamen: favorable al enmascarado previo a la conservación, siempre que se documente la transformación y no se altere el significado probatorio. Un fragmento enmascarado no es una reproducción literal íntegra, pero puede ser una reproducción literal parcial con datos omitidos de manera identificable.

Secuencia: fragmento original → cálculo SHA-256 del original (`originalHash`) → enmascarado documentado → cálculo SHA-256 del fragmento enmascarado (`redactedHash`) → conservación de la evidencia minimizada (fragmento enmascarado, hashes y metadatos de transformación).

| Elemento | Decisión |
|---|---|
| Hash del fragmento original | Recomendado, sujeto a necesidad |
| Hash del fragmento enmascarado | Obligatorio según la metodología propuesta |
| Conservación permanente del original | No |
| Conservación del original en casos excepcionales | Admisible si es necesaria y está justificada |
| Identificación de las omisiones | Obligatoria |
| Registro de versión del enmascarador | Recomendado |
| Registro de fecha de transformación | Recomendado |
| Presentación como copia íntegra original | No permitida |

El hash del original puede calcularse durante el procesamiento sin conservar permanentemente el contenido original. Si se elimina el original, su hash no demuestra por sí solo la correspondencia exacta con el fragmento transformado; tampoco debe presumirse que un hash sea información anónima.

Ejemplo ficticio. Original: «Para obtener información sobre nuestras cookies publicitarias puede contactar con privacidad@example.com o llamar al 900 000 000.» Conservado: «Para obtener información sobre nuestras cookies publicitarias puede contactar con CORREO ENMASCARADO o llamar al TELÉFONO ENMASCARADO.»

Texto de identificación de la evidencia:

> Extracto del contenido original obtenido durante la auditoría. Determinados datos han sido enmascarados conforme a la política de minimización de datos de DesarrolloSeguro. Las omisiones se encuentran identificadas expresamente y no alteran el significado de la declaración objeto de evaluación.

Si el enmascarado elimina información necesaria para acreditar el hallazgo, la evidencia se considera insuficiente o se conserva excepcionalmente el original bajo acceso restringido y con una justificación específica. Fundamento: arts. 5.1.c, 5.1.e, 25 y 32 RGPD; arts. 299.2, 326 y 384 LEC.

### 3.d. Falsos positivos en números de nueve cifras

Dictamen: se admite un criterio conservador, pero no una sustitución indiscriminada sin considerar el contexto probatorio.

| Detección | Tratamiento |
|---|---|
| Teléfono identificado con suficiente certeza | Enmascarar |
| Número potencialmente personal sin contexto suficiente | Enmascarar como dato numérico potencialmente identificativo |
| Número inequívocamente técnico y relevante para la evidencia | Conservar si resulta necesario |

Para los casos ambiguos se usa `[DATO NUMÉRICO ENMASCARADO]` en lugar de `[TELÉFONO ENMASCARADO]`, para no atribuir al dato una naturaleza que el motor no ha podido determinar. Excepciones: referencias normativas, duraciones, identificadores técnicos de cookies y otros valores imprescindibles para interpretar la evidencia. Resolución: se acepta el falso positivo como medida prudencial de minimización cuando no afecte a la capacidad probatoria; si la afecta, la evidencia debe revisarse antes de usarse como fundamento de un hallazgo acreditado.

## 4. Alcance de la regla de ausencia de aviso

Dictamen: favorable a incorporar mapas de calor y redes sociales, siempre que se acredite la finalidad no exenta. El art. 22.2 LSSI no enumera cerradamente las categorías sujetas a consentimiento: depende de la finalidad y necesidad efectiva del almacenamiento o acceso.

| Categoría | Inclusión en la regla |
|---|---|
| Analítica | Sí, cuando no esté exenta |
| Publicidad | Sí, cuando no esté exenta |
| Mapas de calor | Sí, cuando no esté exenta |
| Grabación de sesiones | Sí, cuando no esté exenta |
| Redes sociales | Sí, cuando no esté exenta |
| Elaboración de perfiles | Sí, cuando no esté exenta |
| Personalización no solicitada | Sí, cuando no esté exenta |
| Tecnologías estrictamente necesarias | No |
| Tecnologías de finalidad indeterminada | No como incumplimiento acreditado |

Mapas de calor y grabación de sesiones: analizar movimientos del cursor, desplazamientos, pulsaciones, interacciones o recorridos responde ordinariamente a análisis del comportamiento no estrictamente necesario; con almacenamiento o acceso al terminal y sin exención, aplica el art. 22.2.

Redes sociales: se distingue la mera presencia de una funcionalidad de la utilización efectiva de seguimiento.

| Comportamiento | Activa la regla |
|---|---|
| Enlace convencional a una red social | No |
| Botón pasivo de compartir | No |
| Icono de una red social | No |
| Cookie de seguimiento social instalada en carga limpia | Sí, si se acredita su finalidad no exenta |
| Píxel que almacena o recupera información del terminal sin consentimiento | Sí, si se acredita su finalidad no exenta |
| Cookie necesaria para una funcionalidad expresamente solicitada | No, si se acredita la exención |
| Script de una red social sin comportamiento de almacenamiento o acceso acreditado | No por esta regla |

Resolución para el motor: la condición de activación es la clasificación acreditada como tecnología no exenta, no la pertenencia a una lista cerrada de categorías comerciales, de modo que nuevas categorías puedan incorporarse al catálogo sin modificar el fundamento jurídico. Se ratifican los parámetros del dictamen n.º 10: severidad interna grave; art. 22.2 LSSI; tipificación leve, art. 38.4.g; cuantía máxima ordinaria 30.000 €; AEPD; tope 39/100; duplicidad con regla A: no; la ausencia de mecanismo visible debe acreditarse dentro del alcance observado; la finalidad indeterminada no activa el incumplimiento acreditado.

## 5. Catálogo de rastreadores y atribución del proveedor

### 5.a. Cookies de Pinterest

Dictamen: favorable a su incorporación. La documentación oficial las identifica como tecnologías de su etiqueta publicitaria y de agrupación de acciones de usuarios no identificados, diferencia contextos propios y de terceros e indica persistencia de referencia de un año.

| Cookie | Proveedor de referencia | Categoría | Duración de referencia |
|---|---|---|---|
| _pin_unauth | Pinterest | Publicidad y medición publicitaria | 1 año |
| _pinterest_ct_ua | Pinterest | Publicidad y medición publicitaria | 1 año |

Categoría principal publicidad, con la medición publicitaria como finalidad complementaria. La duración del proveedor debe diferenciarse de la efectivamente observada: si el navegador registra siete días, no se publica un año como duración observada. Fuente oficial: Parámetros de etiquetas y cookies de Pinterest (help.pinterest.com).

### 5.b. Cookies de TikTok

Se considera adecuada la conservación de entradas diferenciadas para `_ttp` y `ttp`, siempre que cada una disponga de documentación específica que acredite su naturaleza como cookie. La documentación oficial identifica `_ttp` como cookie para relacionar eventos de visitantes con campañas publicitarias; `ttp` también aparece como nombre de un campo de su API de eventos, y no debe usarse esa documentación como prueba de la existencia de una cookie denominada `ttp`.

| Entrada | Decisión |
|---|---|
| _ttp | Incorporación respaldada por documentación oficial |
| ttp | Incorporación condicionada a una fuente que la identifique expresamente como cookie |
| Equivalencia automática entre ambas | No permitida |
| Categoría publicitaria | Admisible cuando esté respaldada por la fuente correspondiente |

Queda pendiente examinar la fuente específica utilizada por DesarrolloSeguro para la entrada `ttp`.

### 5.c. Publicación del nombre del proveedor

Dictamen: se permite publicar el nombre del proveedor como atribución al catálogo, sin presentarlo como proveedor técnicamente acreditado en la sesión. La coincidencia por nombre y dominio no acredita que el proveedor haya instalado la cookie, recibido información o intervenido en el tratamiento.

| Evidencia | Texto admisible |
|---|---|
| Coincidencia por nombre y dominio | Tecnología asociada a Pinterest en el catálogo de referencia. |
| Coincidencia y documentación oficial | Tecnología documentada por Pinterest con finalidad publicitaria. |
| Proveedor técnicamente identificado | Tecnología de Pinterest identificada durante la auditoría. |
| Comunicación efectiva acreditada | Se ha observado una comunicación con infraestructura identificada de Pinterest. |
| Transmisión de datos concretos acreditada | Se ha observado la transmisión de los datos identificados en la evidencia. |

La última afirmación requiere evidencias específicas sobre el contenido de la comunicación; no puede deducirse de la presencia de una cookie. Texto general para la tabla de tecnologías:

> La identificación de proveedores y finalidades de referencia se fundamenta en las coincidencias obtenidas mediante el catálogo de tecnologías de DesarrolloSeguro y sus fuentes documentales.
>
> Estas asociaciones no acreditan por sí solas la intervención efectiva del proveedor en la sesión analizada, la recepción de información por su parte ni la finalidad concreta con la que el titular del sitio utiliza la tecnología.

Campos recomendados: referenceProvider, verifiedProvider, referencePurpose, verifiedPurpose, referenceDuration, observedDuration, sourceUrl, sourceVerifiedAt. No debe atribuirse automáticamente a un proveedor la condición de responsable, corresponsable o encargado. Fundamento: art. 22.2 LSSI; arts. 4.7 a 4.10 RGPD.

## 6. Puntuación provisional y sello

Dictamen: favorable a la etiqueta «Provisional» y a no conceder el sello mientras existan comprobaciones esenciales indeterminadas. El texto «Nota calculada con las comprobaciones que se pudieron evaluar» es correcto pero insuficiente: no informa de que hay comprobaciones pendientes que podrían modificar el resultado.

Texto breve aprobado junto a la puntuación:

> Puntuación provisional calculada con las comprobaciones que se han podido evaluar. Existen comprobaciones no concluyentes que podrían modificar el resultado final.

Texto ampliado para el informe:

> La puntuación mostrada tiene carácter provisional, debido a que no ha sido posible completar todas las comprobaciones necesarias para obtener una evaluación concluyente.
>
> El resultado refleja exclusivamente las comprobaciones evaluadas y no constituye una acreditación de cumplimiento respecto de aquellas que permanecen indeterminadas.
>
> No se concede el sello de DesarrolloSeguro mientras existan comprobaciones esenciales pendientes de resolución.

Ejemplo ilustrativo (valores ficticios): «Puntuación de auditoría — Provisional — 92/100 — 19 de 21 comprobaciones evaluadas»; texto breve; «Sello no concedido — Evaluación pendiente de completar.»

| Circunstancia | Puntuación | Sello |
|---|---|---|
| Todas las comprobaciones esenciales completadas | Definitiva | Según criterios de concesión |
| Comprobaciones esenciales indeterminadas | Provisional | No |
| Comprobaciones justificadamente no aplicables | Definitiva, si las restantes están completas | Según criterios de concesión |
| Incumplimientos acreditados y otras comprobaciones indeterminadas | Provisional, manteniendo los topes acreditados | No |
| Error general que invalida la auditoría | No calculable | No |

Los incumplimientos acreditados conservan sus efectos sobre la puntuación aunque otras comprobaciones permanezcan indeterminadas; la provisionalidad no puede eliminar penalizaciones válidamente acreditadas.

Sellos previamente concedidos: si un sitio tiene un sello activo y una nueva auditoría resulta indeterminada, no debe interpretarse como nuevo incumplimiento. Puede establecerse un estado de suspensión temporal o verificación pendiente, diferenciado de la retirada motivada por incumplimientos acreditados:

> Verificación pendiente. La última auditoría no ha permitido confirmar la totalidad de las condiciones necesarias para mantener el sello activo. Esta circunstancia no acredita por sí misma la existencia de nuevos incumplimientos.

La duración de la suspensión y las condiciones de reactivación deben recogerse en las condiciones de concesión y mantenimiento del sello. Fundamento: arts. 5 y 7 de la Ley 3/1991, de Competencia Desleal, cuando resulte aplicable.

## 7. Contenido de terceros en las capturas

Dictamen: desfavorable a limitar el enmascarado de capturas a correos y teléfonos. Una captura puede contener datos personales sin esos elementos; conservarla es un tratamiento de datos personales cuando permite identificar directa o indirectamente a personas físicas; que los datos estén publicados en una página pública no excluye el RGPD.

### 7.a. Elementos que deben contemplarse

| Elemento | Tratamiento recomendado |
|---|---|
| Correos electrónicos personales | Enmascarar |
| Números de teléfono personales | Enmascarar |
| Nombres y apellidos de terceros | Enmascarar cuando sean innecesarios |
| Fotografías de personas identificables | Ocultar cuando sean innecesarias |
| Direcciones particulares | Enmascarar |
| DNI, NIE y otros identificadores personales | Enmascarar |
| Matrículas de vehículos | Enmascarar cuando puedan identificar a personas |
| Datos introducidos en formularios | Enmascarar |
| Identificadores de clientes y pedidos | Enmascarar cuando sean potencialmente personales |
| Datos de menores | Protección reforzada |
| Datos de salud, religión u otras categorías especiales | Evitar su conservación ordinaria |
| Credenciales, tokens y secretos visibles | Eliminar o enmascarar |
| Denominaciones de personas jurídicas | No requieren enmascarado por defecto |
| Logotipos comerciales | No requieren enmascarado por motivos de protección de datos |
| Textos de controles de consentimiento | Conservar |
| Información sobre finalidades de cookies | Conservar |

La identidad de una persona física titular de un sitio, empresario individual o profesional también puede ser dato personal: su conservación debe justificarse por su relevancia para la auditoría.

### 7.b. ¿Es obligatorio difuminar todas las imágenes?

No existe obligación legal general de difuminar todas las imágenes. El RGPD exige que los datos personales sean necesarios, proporcionados y estén adecuadamente protegidos; se recomienda un procedimiento de minimización visual antes de la conservación ordinaria: se ocultan los datos ajenos a la auditoría y se conserva íntegramente el mecanismo de consentimiento.

### 7.c. Procedimiento técnico recomendado

1. Obtener la captura necesaria para la comprobación.
2. Identificar las regiones relevantes para el hallazgo.
3. Recortar las regiones innecesarias cuando sea posible.
4. Detectar y enmascarar los datos personales no necesarios.
5. Verificar que la transformación no elimina información probatoria.
6. Calcular el hash de la evidencia resultante.
7. Conservar la evidencia minimizada y eliminar el original, salvo necesidad justificada.

Se recomienda enmascarado opaco irreversible, no desenfoque débil ni pixelado recuperable. No deben conservarse capas ocultas, metadatos ni elementos que permitan recuperar el contenido enmascarado.

### 7.d. Utilización de Luna para identificar datos personales

Luna puede usarse como herramienta complementaria para identificar regiones potencialmente sensibles, pero no es un mecanismo infalible de anonimización. El envío de una captura original a un proveedor de IA es en sí mismo un tratamiento de la información contenida; el enmascarado posterior no elimina las consecuencias del tratamiento previo.

| Operación | Dictamen |
|---|---|
| Enmascarado local previo al envío a Luna | Preferente |
| Envío de regiones estrictamente necesarias | Preferente |
| Envío de capturas completas sin datos personales | Admisible |
| Envío de capturas completas con datos personales innecesarios | Desaconsejado |
| Envío de datos especialmente protegidos | No autorizado como procedimiento ordinario |
| Conservación de originales por el proveedor de IA | Sujeta a evaluación contractual y jurídica |
| Publicación de capturas originales | No autorizada por defecto |
| Conservación excepcional de originales | Admisible con necesidad acreditada y acceso restringido |

Cuando intervenga un proveedor externo deben verificarse su condición jurídica, condiciones de tratamiento, conservación de datos, subencargados y posibles transferencias internacionales. Base jurídica: arts. 5.1.c, 5.1.e, 5.1.f, 6, 9, 25, 28, 32, 35 y 44-49 RGPD. Advertencia: la autorización del titular de un dominio para realizar una auditoría no equivale al consentimiento de todas las personas cuyos datos aparezcan durante ella; DesarrolloSeguro debe disponer de una base jurídica propia y adecuada para los tratamientos de datos personales que realice.

## 8. Resolución consolidada para implementación

| Apartado | Decisión |
|---|---|
| 1.a | Aprobación condicionada del vocabulario cerrado de omisiones |
| 1.b | Aprobación de los cinco textos diferenciados |
| 1.c | Atribución breve por fila y descargo general |
| 1.d | Publicación exclusiva de la variante específica completa |
| 1.e | Ratificación de la redacción del dictamen n.º 12 |
| 2.a | Aceptación de sinónimos inequívocos; contexto obligatorio |
| 2.b | Aprobación del vocabulario de configuración |
| 2.c | Incorporación de save_preferences |
| 3.a | Conservación excepcional mediante legal_hold |
| 3.b | Aprobación del cómputo de fecha a fecha |
| 3.c | Hash diferenciado del original y del fragmento enmascarado |
| 3.d | Enmascarado conservador sin afectar a la capacidad probatoria |
| 4 | Inclusión de mapas de calor y redes sociales no exentos |
| 5.a | Incorporación de las dos cookies de Pinterest |
| 5.b | Verificación específica pendiente de la cookie ttp |
| 5.c | Publicación del proveedor como asociación documental |
| 6 | Puntuación provisional y ausencia de sello |
| 7 | Minimización visual, no limitada a correos y teléfonos |

Parámetros sancionadores ratificados: incumplimiento informativo acreditado, tope 50/100; instalación sin consentimiento y ausencia acreditada de mecanismo visible, tope 39/100; candidato a incumplimiento, 0 puntos; comprobación incompleta, sin penalización directa; cuantía máxima ordinaria LSSI 30.000 €; tipificación leve; severidad interna de incumplimientos acreditados grave; AEPD; sin acumulación automática por los mismos hechos.

## 9. Referencias

Ley 34/2002 (LSSI); RGPD; LOPDGDD; Código Civil (cómputo de plazos); Ley de Enjuiciamiento Civil; Ley de Competencia Desleal; Reglamento eIDAS; Guía de cookies de la AEPD; Sentencia Planet49, C-673/17; documentación oficial de Pinterest y TikTok.

## 10. Conclusión del dictamen y autorización condicionada

Es jurídicamente defendible proceder a la conexión de los módulos correspondientes a los apartados 1 y 3 con el sistema de generación de informes, incorporando los textos y condiciones de este dictamen. Antes de su activación en producción deben resolverse:

- Verificar la fuente documental específica de la cookie `ttp`.
- Comprobar que las omisiones informativas solo generan hallazgos acreditados cuando concurren sus presupuestos jurídicos.
- Implementar la conservación excepcional de evidencias afectadas por reclamaciones.
- Validar que el enmascarado no altera el significado de las evidencias.
- Revisar las condiciones de tratamiento de capturas por el proveedor de inteligencia artificial.
- Verificar que las capturas conservadas no contienen datos personales innecesarios.
- Establecer las condiciones de suspensión y reactivación de sellos previamente concedidos.

No se recomienda bloquear el desarrollo ni la integración de los módulos, pero sí mantener desactivadas las funcionalidades cuya publicación dependa de requisitos probatorios o de protección de datos todavía no satisfechos.

Reservas: no se ha examinado el código fuente, la implementación efectiva del enmascarador, las condiciones contractuales del proveedor de IA ni la fuente específica utilizada para `ttp`. Los identificadores técnicos, plazos internos de conservación, topes de puntuación, periodicidad de revisión de evidencias y estados de suspensión del sello son propuestas metodológicas, no obligaciones legales expresas.
