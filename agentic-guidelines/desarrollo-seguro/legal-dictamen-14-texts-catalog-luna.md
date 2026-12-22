# Dictamen jurídico n.º 14. Textos definitivos, catálogo de tecnologías, protección de evidencias y condiciones de activación de inteligencia artificial

Fecha de recepción: 2026-12-21. Respuesta a la consulta 10. Ámbito: España y Unión Europea. Destinatario: DesarrolloSeguro.

Objeto: resolver las cuestiones pendientes del dictamen n.º 13, establecer las condiciones para integrar los textos en el informe público y determinar los requisitos jurídicos mínimos para activar Luna como componente del motor de auditoría V2. Se mantienen los principios de los dictámenes anteriores: separación entre información declarada, observada y acreditada; ausencia de penalización por incertidumbre; minimización de datos personales; y subordinación de las conclusiones jurídicas a criterios previamente definidos y verificables.

## 1. Textos pendientes de aprobación

### 1.a. Documento accesible en formato no procesable (unsupported_format)

Dictamen: favorable a una redacción específica. Aunque el texto genérico del dictamen n.º 12 es jurídicamente aceptable, es preferible identificar expresamente que la limitación corresponde al procedimiento de auditoría y no al titular.

Texto definitivo:

> Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Aunque ha sido posible acceder a él, su formato no ha permitido completar la lectura mediante el procedimiento automatizado de auditoría.
>
> La comprobación de las obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

| Parámetro | Resolución |
|---|---|
| Estado | unsupported_format |
| Severidad | Informativa |
| Penalización | 0 puntos |
| Cuantía sancionadora | No procede |
| Completitud | Incompleta |

Esta redacción también podrá utilizarse para documentos PDF escaneados cuyo contenido no pueda extraerse mediante las herramientas disponibles.

### 1.b. Acceso restringido por el sitio

Dictamen: favorable a distinguir entre una restricción observada y una restricción atribuible al sitio o a su infraestructura. Un código de respuesta HTTP aislado no permite determinar el origen, motivo o carácter permanente de una restricción.

| Evidencia | Suficiencia |
|---|---|
| HTTP 403 aislado | Insuficiente para atribución concluyente |
| HTTP 401 aislado | Indicio de requisito de autenticación |
| HTTP 429 aislado | Indicio de limitación de peticiones |
| Error HTTP 500 o 503 | No acredita una restricción deliberada |
| Cabeceras identificativas de un WAF | Indicio complementario |
| Página explícita de bloqueo | Evidencia relevante |
| Bloqueo reproducible en contextos limpios | Evidencia relevante |
| Respuesta atribuible al servidor o infraestructura del sitio, reproducible y con motivo explícito | Suficiente para atribuir técnicamente la restricción |

Para utilizar una atribución específica deberán conservarse, como mínimo, la URL solicitada, la fecha y hora, el código de respuesta, las cabeceras relevantes, el contenido de la respuesta cuando exista y el resultado de una comprobación adicional. No deberá afirmarse que el titular ha bloqueado deliberadamente la auditoría: la restricción puede proceder de una configuración automatizada de seguridad o de un proveedor de infraestructura.

Texto definitivo, restricción atribuible:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web.
>
> Las respuestas obtenidas durante la auditoría permiten atribuir la restricción de acceso al sitio web o a su infraestructura de prestación del servicio.
>
> No ha sido posible examinar el contenido del documento ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.

Texto definitivo, origen de la restricción indeterminado:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría no ha sido posible acceder a su contenido debido a una restricción cuyo origen no se ha podido determinar.
>
> La comprobación ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

En ambos casos, penalización de cero puntos. La existencia de una restricción no autoriza al motor a eludir controles de acceso, sistemas de autenticación o mecanismos de protección del sitio.

### 1.c. Atribución genérica de política de privacidad o CMP

Dictamen: favorable a las dos fórmulas propuestas. Se aprueban literalmente:

* «Según la información publicada por el sitio: finalidad.»
* «Según la política de cookies del sitio: finalidad.»

También las variantes cuando la fuente esté identificada:

* «Según la política de privacidad del sitio: finalidad.»
* «Según el gestor de consentimiento del sitio: finalidad.»

El uso de los dos puntos es adecuado. La finalidad incorporada debe corresponder a una declaración efectivamente localizada; si se utiliza una categoría normalizada por el motor, no debe presentarse como cita textual del titular. Se mantiene el descargo general asociado a la tabla aprobado en el dictamen n.º 13.

### 1.d. Formato de las omisiones informativas

Dictamen: se admiten párrafos independientes y viñetas; se recomienda viñetas, para facilitar la identificación individual de cada omisión.

Formato aprobado:

> Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:
>
> * La finalidad de las tecnologías utilizadas.
> * El periodo durante el cual permanecen activas las cookies.
> * La información sobre cómo retirar el consentimiento previamente otorgado.
>
> Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la LSSI.

Las omisiones anteriores son ilustrativas: el motor incorpora exclusivamente las acreditadas en cada auditoría. Se mantiene un único fundamento sancionador y un único tope de puntuación cuando las omisiones formen parte del mismo incumplimiento informativo.

## 2. Discrepancia basada exclusivamente en el catálogo

Dictamen: favorable a recuperar el hallazgo documental del dictamen n.º 12, con una denominación que evite confundirlo con una contradicción técnicamente acreditada. El dictamen n.º 13 pretendía impedir que la diferencia se elevara automáticamente a incumplimiento acreditado, no eliminar su publicación. Se sustituye la denominación «Discrepancia documental».

Texto definitivo:

> **Diferencia entre la finalidad declarada y la clasificación de referencia**
>
> El titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. Sin embargo, su identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad de [categoría de referencia].
>
> Esta diferencia no permite determinar por sí sola la finalidad efectiva de la tecnología utilizada por el sitio ni acreditar un incumplimiento de las obligaciones de información o consentimiento.

| Parámetro | Resolución |
|---|---|
| Coincidencia por nombre y dominio | Admitida como evidencia de asociación documental |
| Fuente de referencia verificable | Obligatoria |
| Finalidad declarada inequívocamente asociada a la cookie | Obligatoria |
| Severidad | Informativa |
| Penalización | 0 puntos |
| Tope de puntuación | Ninguno |
| Cuantía sancionadora | No procede |
| Incumplimiento acreditado | No |
| Clasificación jurídica definitiva | Indeterminada |

Cuando la coincidencia sea débil, el nombre sea genérico o exista una posibilidad razonable de confusión entre tecnologías, la diferencia permanece registrada exclusivamente a nivel interno. Fundamento: art. 22.2 LSSI y deber general de diligencia en la publicación de información potencialmente perjudicial para terceros.

## 3. Vocabulario de controles de consentimiento

### 3.a. Sinónimos de «Guardar preferencias»

Favorable. Todos deben estar inequívocamente asociados a un mecanismo de gestión del consentimiento; permiten acreditar la presencia de un mecanismo de confirmación de preferencias, pero no determinar automáticamente si su uso produce aceptación, rechazo o consentimiento parcial.

| Texto | Clasificación |
|---|---|
| Guardar preferencias | save_preferences |
| Guardar configuración | save_preferences |
| Save preferences | save_preferences |
| Save settings | save_preferences |
| Guardar selección | save_preferences |
| Save choices | save_preferences |
| Confirmar selección | save_preferences |
| Confirm choices | save_preferences |

### 3.b. Sinónimos adicionales de aceptación y configuración

Favorable. El vocabulario anterior no es una enumeración lingüística exhaustiva.

| Texto | Clasificación |
|---|---|
| Aceptar cookies | accept |
| Aceptar todas las cookies | accept |
| Accept cookies | accept |
| Accept all cookies | accept |
| Configurar las cookies | configure |
| Configuración de cookies | configure |
| Gestionar las cookies | configure |
| Configure cookies | configure |
| Manage cookies | configure |

Podrán normalizarse mayúsculas, espacios, signos de puntuación y artículos gramaticales que no alteren el significado. No deben usarse coincidencias parciales indiscriminadas: «No aceptar cookies» no se clasifica como aceptación por contener «aceptar cookies».

### 3.c. Contexto obligatorio para los controles de rechazo

Dictamen: desfavorable a contabilizar controles de rechazo sin contexto. La exigencia de contexto se aplica a todos los controles, incluidos los de rechazo; la omisión en el dictamen anterior no pretendía establecer una excepción. Un botón «Rechazar» puede corresponder a una oferta comercial, solicitud de permisos, invitación, operación de compra u otra funcionalidad ajena a las cookies.

| Tipo de control | Contexto de consentimiento obligatorio |
|---|---|
| accept | Sí |
| reject | Sí |
| configure | Sí |
| save_preferences | Sí |
| dismiss | Sí, para atribuirlo al mecanismo |
| informational | Sí, para atribuirlo al mecanismo |

Contexto suficiente: control integrado en un elemento identificado como gestor de consentimiento, relacionado mediante el DOM o el árbol de accesibilidad con información sobre cookies, o asociado visualmente de manera inequívoca a dicho mecanismo. La mera proximidad visual no prevalece sobre evidencias funcionales contradictorias. Fundamento: art. 22.2 LSSI; arts. 4.11 y 7 y considerando 32 RGPD.

## 4. Enmascarado de datos

### 4.a. Unificación de etiquetas

Favorable a unificar mediante corchetes:

| Tipo de dato | Etiqueta definitiva |
|---|---|
| Correo electrónico | [CORREO ENMASCARADO] |
| Teléfono | [TELÉFONO ENMASCARADO] |
| Número de naturaleza indeterminada | [DATO NUMÉRICO ENMASCARADO] |
| Nombre personal | [NOMBRE ENMASCARADO] |
| Dirección personal | [DIRECCIÓN ENMASCARADA] |
| Identificador personal | [IDENTIFICADOR ENMASCARADO] |
| Credencial o secreto | [DATO CONFIDENCIAL ENMASCARADO] |
| Otro dato personal | [DATO PERSONAL ENMASCARADO] |

Los corchetes distinguen las sustituciones de DesarrolloSeguro del contenido original. El motor no presenta el fragmento como reproducción literal íntegra, sino como extracto con enmascarado identificado.

### 4.b. Números de nueve cifras

Favorable a la regla propuesta, con condiciones:

| Circunstancia | Tratamiento |
|---|---|
| Nueve cifras con contexto telefónico inequívoco | [TELÉFONO ENMASCARADO] |
| Nueve cifras sin contexto suficiente | [DATO NUMÉRICO ENMASCARADO] |
| Número técnico inequívoco y necesario para la evidencia | Conservar |
| Número técnico no necesario | Puede enmascararse |
| Enmascarado que altera el significado probatorio | Invalidar la evidencia o revisar excepcionalmente el original |

El contexto telefónico incluye variantes como «tel.», «teléfono», «móvil», «llamar», «phone», «telephone» y «mobile», siempre que estén efectivamente vinculadas al número. La regla de nueve cifras es una medida parcial de detección: no cubre todos los formatos telefónicos internacionales, prefijos, separadores o extensiones. No se exige detección infalible, pero sí un procedimiento proporcionado y evaluado periódicamente. Fundamento: arts. 5.1.c, 25 y 32 RGPD.

### Resolución sobre los apartados que bloquean la conexión al informe

Es jurídicamente defendible integrar los textos de los apartados 1, 3 y 4 con las redacciones y condiciones anteriores. La publicación de resultados sigue condicionada a la validación de las evidencias y a la correcta separación entre hallazgos informativos, candidatos e incumplimientos acreditados.

## 5. Catálogo de tecnologías

### 5.a. Cookie ttp de TikTok

Favorable a aceptar la política oficial de cookies de TikTok como fuente documental primaria; no es necesario que proceda de documentación técnica para desarrolladores. Condiciones:

| Requisito | Obligatorio |
|---|---|
| Identificación literal de ttp como cookie | Sí |
| Diferenciación respecto de _ttp | Sí |
| Finalidad documentada | Sí, para asignar categoría |
| Dominio o contexto de utilización documentado | Sí, para establecer reglas de coincidencia específicas |
| URL oficial de origen | Sí |
| Fecha de verificación | Sí |
| Conservación del fragmento documental relevante | Sí |

La identificación expresa de ttp como cookie no permite extrapolar las características de `_ttp`. Se acepta la fuente propuesta condicionada a que el fragmento conservado confirme los extremos indicados. El abogado no pudo acceder directamente al contenido de la política de TikTok: se acepta la naturaleza de la fuente, pero queda pendiente la comprobación independiente de su contenido literal.

### 5.b. Restricción de _pinterest_ct_ua a ct.pinterest.com

Favorable a mantener una cobertura conservadora. La documentación oficial identifica `_pinterest_ct_ua` como variante de terceros de `_pin_unauth`, pero no especifica el dominio.

| Configuración | Decisión |
|---|---|
| Reconocimiento limitado a ct.pinterest.com | Aceptable si existe evidencia técnica de dicha asociación |
| Ampliación a cualquier dominio de Pinterest | No, sin evidencia adicional |
| Reconocimiento en cualquier dominio por nombre | No |
| Registro interno de coincidencias fuera del dominio previsto | Sí |
| Ampliación posterior mediante evidencias reproducibles | Sí |

Si la asociación con ct.pinterest.com tampoco dispone de evidencia técnica propia, se trata como hipótesis de reconocimiento y no como atribución verificada. No se bloquea el despliegue por esta pérdida de cobertura.

### 5.c. Incorporación de _epik, _derived_epik y _pin_aem

Favorable a incorporar las tres al catálogo de referencia como tecnologías ordinariamente no exentas, sin perjuicio de la acreditación de su utilización efectiva.

| Cookie | Categoría principal | Finalidad de referencia |
|---|---|---|
| _epik | Publicidad | Identificación y atribución de tráfico publicitario |
| _derived_epik | Publicidad | Identificación y coincidencia de usuarios |
| _pin_aem | Publicidad | Coincidencia mejorada mediante información de clientes sometida a hash |

Sobre `_pin_aem`: aplicar una función hash a información personal no implica anonimización; no debe afirmarse que contiene información anónima por estar hasheada, ni que el sitio transmite correos, teléfonos o nombres por detectar su presencia (se necesitan evidencias técnicas específicas). Se recomienda no conservar el valor íntegro de la cookie cuando su nombre, dominio, atributos y momento de instalación basten. Fundamento: art. 22.2 LSSI; arts. 4.1, 4.5, 5 y 6 RGPD.

## 6. Condiciones jurídicas para activar Luna en producción

Principal condicionante jurídico del despliegue. La desactivación del almacenamiento por el proveedor, la ausencia de herramientas externas y la prohibición de redirecciones son medidas técnicas favorables, pero no sustituyen las obligaciones del RGPD. Debe distinguirse entre el tratamiento local de las capturas y su posterior comunicación al proveedor de IA.

### 6.a. Base jurídica propia para tratar las capturas

Favorable a fundamentar el tratamiento incidental de datos personales en el interés legítimo del art. 6.1.f RGPD, previa evaluación documentada. Finalidad: realizar comprobaciones de seguridad, privacidad y transparencia sobre sitios autorizados y conservar las evidencias necesarias. La autorización del titular del dominio fundamenta la relación contractual con él, pero no autoriza a tratar datos de terceros.

| Tratamiento | Base jurídica potencial |
|---|---|
| Datos del cliente necesarios para ejecutar el servicio contratado | Art. 6.1.b RGPD, cuando el interesado sea parte del contrato |
| Captación incidental de datos de terceros | Art. 6.1.f RGPD |
| Conservación de evidencias para defender reclamaciones | Art. 6.1.f RGPD |
| Cumplimiento de obligaciones legales concretas | Art. 6.1.c RGPD |
| Categorías especiales de datos | Requiere además una excepción válida del art. 9.2 RGPD |

Evaluación mínima de interés legítimo antes de activar Luna (documento interno): finalidad (reconocimiento de controles y elementos informativos relacionados con la auditoría); interés legítimo (prestación del servicio y acreditación de resultados); necesidad (por qué las comprobaciones deterministas no bastan en ciertos casos); alternativas (DOM, árbol de accesibilidad, extracción textual y recortes locales); datos potencialmente tratados (información visible incidentalmente); personas afectadas (titulares, empleados, usuarios y otros terceros); riesgos (captación innecesaria, comunicación externa, conservación y errores de reconocimiento); garantías (minimización, enmascarado, acceso restringido y limitación de conservación); ponderación; conclusión (autorizado, condicionado o rechazado). También deben examinarse las obligaciones de información de los arts. 13 y 14 RGPD, incluida la posible aplicación justificada del art. 14.5. No se exige recabar el consentimiento individual de quienes aparezcan incidentalmente, si existe otra base jurídica válida.

### 6.b. Evaluación contractual del proveedor de IA

Dictamen: las condiciones públicas ordinarias del proveedor no bastan por sí solas cuando actúa como encargado. El art. 28.3 RGPD exige contrato u otro instrumento jurídico vinculante. Un acuerdo de tratamiento electrónico incorporado válidamente a las condiciones del servicio puede satisfacerlo.

Requisitos contractuales mínimos (todos obligatorios): identificación de la entidad jurídica prestadora; determinación de su condición de encargado o responsable; acuerdo de tratamiento conforme al art. 28 cuando actúe como encargado; tratamiento conforme a instrucciones documentadas; compromisos de confidencialidad; medidas de seguridad; regulación de subencargados; asistencia en el ejercicio de derechos; asistencia ante incidentes de seguridad; eliminación o devolución de datos; información sobre transferencias internacionales; posibilidad de acreditar el cumplimiento contractual. Fundamento: arts. 28, 29, 32 y 44 a 49 RGPD.

| Medida actual | Valoración |
|---|---|
| Almacenamiento desactivado | Favorable, sujeto a verificación contractual |
| Herramientas externas desactivadas | Favorable |
| Redirecciones prohibidas | Favorable |
| Ausencia de navegación autónoma del modelo | Favorable |
| Ausencia de reutilización para entrenamiento | Debe verificarse |
| Retención por motivos de seguridad o prevención de abusos | Debe verificarse |
| Ubicación del procesamiento | Debe verificarse |
| Acceso remoto desde terceros países | Debe verificarse |
| Acuerdo de tratamiento de datos | Pendiente de comprobación |

Una opción de almacenamiento desactivado no acredita que no exista retención operativa, registro de seguridad o acceso del proveedor. Dado que DesarrolloSeguro ha establecido como criterio propio el uso de infraestructura y servicios dentro del EEE, debe comprobarse que el proveedor lo satisface; la existencia de mecanismos válidos de transferencia internacional no convierte tratamientos fuera del EEE en compatibles con esa política empresarial. Excepción: si se garantiza que la información remitida al proveedor no contiene datos personales ni permite razonablemente identificar a personas físicas, el art. 28 no es exigible respecto de ese flujo; el tratamiento local previo de las capturas originales seguiría sujeto al RGPD. Resolución: antes de activar Luna debe verificarse el acuerdo aplicable al servicio y endpoint concretos, salvo que se acredite que el flujo remitido es exclusivamente anónimo.

### 6.c. Evaluación de impacto (EIPD)

Dictamen: no es automáticamente obligatoria por el mero uso de IA, pero sí obligatoria una evaluación previa documentada del riesgo que determine si procede realizarla (art. 35 RGPD; criterios AEPD, con fundamentación de la decisión de no realizarla).

| Factor | Incidencia |
|---|---|
| Utilización de IA | Factor de riesgo que debe valorarse |
| Auditorías automatizadas de múltiples dominios | Depende de su escala y alcance |
| Captación incidental de datos personales | Factor de riesgo |
| Tratamiento sistemático de datos de personas | Puede elevar sustancialmente el riesgo |
| Captación de datos de menores | Riesgo elevado |
| Captación de categorías especiales | Riesgo elevado |
| Comunicación a un proveedor externo | Requiere evaluación |
| Elaboración de perfiles de personas físicas | Puede determinar la necesidad de EIPD |
| Decisiones automatizadas sobre personas físicas | Puede determinar la necesidad de EIPD |
| Evaluación de sitios web, no de personas | Factor favorable, no excluyente |
| Minimización local previa | Factor favorable |
| Envío exclusivo de regiones necesarias | Factor favorable |
| Conservación limitada | Factor favorable |

| Escenario | Dictamen |
|---|---|
| Envío exclusivo de regiones sin datos personales | No se exige EIPD por ese envío; evaluar el tratamiento local previo |
| Captación incidental limitada y minimizada, sin alto riesgo probable | Puede bastar una evaluación documentada de riesgos y necesidad de EIPD |
| Capturas completas remitidas sistemáticamente con datos personales | Evaluación reforzada; puede resultar obligatoria la EIPD |
| Tratamiento a gran escala de categorías especiales | EIPD obligatoria (art. 35.3.b) |
| Alto riesgo probable | EIPD obligatoria |
| Alto riesgo residual no mitigable suficientemente | Consulta previa a la autoridad de control (art. 36) |

Una EIPD, cuando proceda, incluye descripción del tratamiento, necesidad y proporcionalidad, análisis de riesgos y medidas. Resolución: no se exige una EIPD completa automáticamente antes de activar Luna; se exige documentar la evaluación de riesgos y la decisión motivada sobre su necesidad. Para una conclusión definitiva faltan el volumen previsto de auditorías, el número y naturaleza de las capturas, los tipos de sitios admitidos y el flujo exacto remitido al proveedor.

### 6.d. Enmascarado local previo al envío

Dictamen: favorable a utilizar exclusivamente las regiones necesarias del aviso como procedimiento ordinario. No hay obligación general de implementar un detector universal de rostros, nombres, formularios y datos personales; la obligación consiste en limitar los datos tratados a los necesarios y aplicar medidas proporcionadas al riesgo. Se recomienda evitar un sistema complejo de anonimización de capturas completas cuando el objetivo pueda alcanzarse mediante recortes locales.

Procedimiento aprobado: comprobaciones deterministas locales (DOM, árbol de accesibilidad y geometría) → identificación de regiones relevantes (avisos, diálogos, controles y textos asociados) → recorte y minimización local → región apta: enviar a Luna; región no apta: enmascarar o no enviar.

| Tipo de captura | Requisito mínimo |
|---|---|
| Región del aviso sin datos personales | Envío admisible |
| Región con correo o teléfono personal | Enmascarado previo si no resulta necesario |
| Región con nombres personales innecesarios | Enmascarado previo |
| Región con fotografías o rostros innecesarios | Exclusión o enmascarado |
| Región con campos de formularios cumplimentados | Exclusión o enmascarado |
| Región con datos de menores | Evitar el envío ordinario |
| Región con categorías especiales de datos | Evitar el envío ordinario |
| Captura completa | Justificación específica de necesidad y medidas de minimización adecuadas |

Reconocimiento de la ausencia de aviso: cuando no se ha localizado ningún aviso puede no existir una región concreta que remitir. Esto no autoriza automáticamente el envío de la captura completa. Orden de comprobación:

| Prioridad | Técnica |
|---|---|
| 1 | Inspección determinista del DOM y árbol de accesibilidad |
| 2 | Identificación local de elementos superpuestos, diálogos y regiones fijas |
| 3 | Reconocimiento visual local, cuando esté disponible |
| 4 | Envío de regiones candidatas previamente minimizadas |
| 5 | Envío excepcional de captura completa minimizada y justificada |
| 6 | Resultado indeterminado si no puede realizarse una comprobación suficiente |

No debe usarse la ausencia de regiones candidatas como prueba autónoma de inexistencia de un mecanismo de consentimiento. Si DesarrolloSeguro no dispone de un procedimiento suficientemente fiable para minimizar capturas completas, debe mantener desactivada esa modalidad de envío, sin impedir el uso de Luna sobre regiones acotadas.

Requisitos mínimos de activación de Luna (lista de comprobación previa a producción, 10 pendientes de verificar):

1. Evaluación documentada del interés legítimo y de las bases jurídicas aplicables.
2. Evaluación de riesgos y decisión motivada sobre la necesidad de EIPD.
3. Acuerdo de tratamiento de datos aplicable o acreditación de un flujo exclusivamente anónimo.
4. Verificación de retención, entrenamiento, subencargados y ubicación del procesamiento.
5. Envío ordinario limitado a regiones necesarias y minimizadas.
6. Bloqueo de capturas completas cuando no puedan minimizarse adecuadamente.
7. Validación estructurada de las respuestas de Luna mediante reglas deterministas.
8. Resultado indeterminado ante evidencias insuficientes.
9. Documentación del flujo de datos, controles de acceso y conservación.
10. Información de privacidad actualizada y registro de actividades cuando resulte exigible.

Resolución del apartado 6: jurídicamente viable activar Luna inicialmente en una modalidad restringida de reconocimiento de regiones minimizadas, una vez satisfechos los requisitos. No se recomienda autorizar inicialmente el envío indiscriminado de capturas completas.

## 7. Conservación excepcional de evidencias

### 7.a. Autorización para levantar un legal_hold

Favorable a una decisión interna documentada adoptada por una persona expresamente autorizada; no hace falta un abogado externo. La responsabilidad corresponde al responsable del tratamiento a través de personas o funciones autorizadas.

| Interviniente | Función |
|---|---|
| Responsable de DesarrolloSeguro o persona delegada | Autorizar el levantamiento |
| Responsable técnico | Ejecutar la decisión autorizada |
| Asesor jurídico | Valorar controversias y procedimientos complejos |
| Delegado de protección de datos, si existe | Asesorar y supervisar, sin sustituir la decisión del responsable |
| Proceso automatizado | Ejecutar la eliminación una vez autorizada y vencidos los plazos |

En una organización pequeña una misma persona puede asumir varias funciones, si queda documentada su capacidad. Registro mínimo obligatorio: identificador de la reclamación; evidencias afectadas; motivo de conservación excepcional; estado de la reclamación; motivo del levantamiento; plazo ordinario restante; persona autorizante; fecha y hora; resultado (mantener, levantar o revisar posteriormente). Con procedimiento judicial o administrativo pendiente, obligación específica de conservación o controversia relevante, se recomienda revisión jurídica antes de levantar. El levantamiento no implica eliminación inmediata: debe comprobarse si sigue vigente el plazo ordinario.

### 7.b. Registro de la revisión semestral

Suficiente una anotación electrónica trazable; no se exige firma cualificada ni manuscrita. Datos mínimos obligatorios: identificador del legal_hold; fecha y hora de revisión; persona revisora; estado de la reclamación; justificación de la conservación restante; decisión adoptada; fecha de próxima revisión si continúa activo. Se recomiendan registros protegidos frente a modificaciones no autorizadas y un historial de decisiones. La periodicidad semestral es adecuada como criterio interno, sin perjuicio de revisiones anticipadas por cambios relevantes. Fundamento: arts. 5.1.e, 5.2, 17.3.e, 24 y 32 RGPD.

## 8. Sellos: suspensión, retirada y reactivación

### 8.a. Plazo máximo de suspensión

Se recomienda un plazo máximo de siete días naturales en «Verificación pendiente». No existe plazo legal específico; es una decisión metodológica que debe recogerse en las condiciones públicas de concesión y mantenimiento. Régimen: Sello activo (última evaluación concluyente y requisitos satisfechos) → nueva auditoría esencial no concluyente → Verificación pendiente (suspensión inmediata del distintivo activo, máximo siete días) → Reactivado (evaluación completa y requisitos satisfechos) o Retirado (incumplimiento incompatible con el sello o vencimiento del plazo sin verificación). Durante la suspensión el sello no se muestra como activo ni conserva una apariencia que induzca a interpretar que la certificación sigue plenamente vigente.

### 8.b. Condiciones de retirada

| Circunstancia | Decisión |
|---|---|
| Incumplimiento acreditado incompatible con los requisitos del sello | Retirada inmediata |
| Puntuación inferior al mínimo exigido | Retirada inmediata |
| Comprobación esencial indeterminada | Suspensión |
| Siete días sin recuperar una evaluación concluyente | Retirada por imposibilidad de verificación |
| Retirada de la autorización del titular | Desactivación conforme a las condiciones del servicio |
| Error general del motor | Suspensión, sin atribuir incumplimientos al titular |

Debe diferenciarse la retirada por incumplimiento acreditado de la retirada por imposibilidad de verificar el cumplimiento.

Texto definitivo, suspensión:

> **Verificación pendiente**
>
> La última auditoría no ha permitido confirmar la totalidad de las condiciones necesarias para mantener el sello activo.
>
> El sello permanece temporalmente suspendido mientras se realizan comprobaciones adicionales. Esta circunstancia no acredita por sí misma la existencia de nuevos incumplimientos.

Texto definitivo, retirada por falta de verificación:

> **Sello retirado por imposibilidad de verificación**
>
> No ha sido posible confirmar, dentro del plazo establecido, la totalidad de las condiciones necesarias para mantener el sello de DesarrolloSeguro.
>
> Por este motivo, el sello ha dejado de estar activo. Esta retirada no implica por sí misma que se haya acreditado un incumplimiento normativo.

Texto definitivo, retirada por incumplimiento de requisitos:

> **Sello retirado**
>
> Los resultados de la última auditoría acreditan circunstancias incompatibles con los requisitos establecidos para mantener el sello de DesarrolloSeguro.
>
> La retirada responde a los criterios de evaluación y concesión del distintivo y no constituye una resolución sancionadora de una autoridad administrativa.

### 8.c. Condiciones de reactivación

Admisible la reactivación automática cuando se cumplan todas: nueva auditoría válida y concluyente; comprobaciones esenciales completadas; puntuación mínima de concesión alcanzada; ausencia de incumplimientos incompatibles con el sello; autorización del titular vigente; evidencias de la nueva auditoría disponibles; actualización de la ficha pública; registro de la fecha de reactivación. No se exigen dos auditorías consecutivas favorables como requisito general; con resultados contradictorios o indicios de comportamiento intermitente se mantiene el estado no concluyente hasta disponer de evidencias suficientes.

Texto definitivo, reactivación:

> **Sello activo**
>
> Una nueva auditoría ha permitido verificar las condiciones exigidas por la metodología de DesarrolloSeguro para mantener el sello activo.
>
> El distintivo ha sido reactivado conforme a los resultados y al alcance de la última evaluación concluyente.

Fundamento: arts. 5 y 7 de la Ley 3/1991, de Competencia Desleal, cuando resulte aplicable, y principio general de transparencia respecto del alcance y vigencia de las afirmaciones publicadas.

## 9. Resolución consolidada para implementación

| Apartado | Decisión |
|---|---|
| 1.a | Aprobación de texto específico para unsupported_format |
| 1.b | Dos textos diferenciados según atribución de la restricción |
| 1.c | Aprobación de las fórmulas de atribución con dos puntos |
| 1.d | Viñetas preferentes; párrafos admitidos |
| 2 | Recuperar diferencia documental como hallazgo informativo |
| 3.a | Aprobación de sinónimos de guardar preferencias |
| 3.b | Aprobación de sinónimos adicionales |
| 3.c | Contexto obligatorio también para rechazo |
| 4.a | Unificación de etiquetas entre corchetes |
| 4.b | Aprobación del enmascarado contextual de números |
| 5.a | Fuente oficial de TikTok admisible; contenido pendiente de comprobación independiente |
| 5.b | Cobertura restrictiva de Pinterest aceptable con evidencia del dominio |
| 5.c | Incorporación de _epik, _derived_epik y _pin_aem |
| 6.a | Interés legítimo sujeto a evaluación documentada |
| 6.b | Acuerdo del art. 28 cuando exista tratamiento por cuenta de DesarrolloSeguro |
| 6.c | Evaluación previa de riesgos y necesidad de EIPD |
| 6.d | Regiones minimizadas como modalidad ordinaria |
| 7.a | Levantamiento autorizado y documentado del legal_hold |
| 7.b | Anotación electrónica trazable suficiente |
| 8.a | Suspensión máxima propuesta de siete días |
| 8.b | Diferenciar motivos de retirada |
| 8.c | Reactivación mediante nueva auditoría concluyente |

## 10. Autorización condicionada por bloques

| Bloque | Dictamen |
|---|---|
| Conexión de textos al informe | Favorable |
| Vocabulario de controles | Favorable con contexto obligatorio |
| Enmascarado textual | Favorable |
| Diferencias documentales | Favorable sin penalización |
| Ampliación del catálogo | Favorable con las reservas indicadas |
| Conservación excepcional | Favorable |
| Gestión de sellos | Favorable con actualización de condiciones públicas |
| Activación de Luna sobre regiones minimizadas | Favorable condicionada |
| Activación de Luna sobre capturas completas indiscriminadas | Desfavorable |

## 11. Referencias

Ley 34/2002 (LSSI); RGPD; LOPDGDD; Ley de Competencia Desleal; Guía de cookies de la AEPD; AEPD: evaluaciones de impacto y tratamientos que no requieren EIPD; documentación oficial de Pinterest; política de cookies de TikTok (fuente propuesta, pendiente de verificación literal).

## 12. Conclusión y reservas

Las cuestiones de textos publicables, vocabulario de controles y enmascarado textual quedan suficientemente resueltas para continuar su integración técnica. Respecto de Luna, no es necesario desarrollar previamente un sistema universal de detección de datos personales en imágenes ni realizar automáticamente una EIPD completa: la alternativa consiste en limitar el tratamiento a regiones necesarias, documentar los riesgos y verificar las garantías contractuales del proveedor.

Permanecen pendientes de resolución definitiva:

* El acuerdo contractual aplicable al proveedor de Luna y al servicio concreto utilizado.
* Las condiciones efectivas de retención, procesamiento, acceso y transferencias internacionales.
* El volumen previsto de auditorías y los flujos de capturas, necesarios para resolver definitivamente la exigibilidad de una EIPD.
* La comprobación literal de la fuente de TikTok para ttp.
* La evidencia técnica que sustenta la asociación de _pinterest_ct_ua con ct.pinterest.com.

El plazo de siete días para la suspensión del sello, la revisión semestral de las conservaciones excepcionales, los identificadores técnicos y las reglas de presentación son decisiones metodológicas propuestas, no exigencias legales expresas. No se ha examinado el código fuente ni los contratos efectivos del proveedor de IA.
