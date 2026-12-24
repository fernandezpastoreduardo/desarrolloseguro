# Política de cookies del sitio como evidencia (V2)

Estado: especificación (no implementada). Fecha: 2026-12-21. Decisiones del desarrollador del 2026-12-21 recogidas en las secciones 3 y 4 (incluidas las de la entrevista Q6-Q11). Puntos sin decidir, en la sección 8. Actualización 2026-12-21 (dictamen #11): el abogado sustituye la clasificación de cookies por la política (decisión 1, criterios 1 y 12) y fija la atribución documental, los requisitos de Luna y el modelo de cuatro dimensiones; ver la sección 11, que prevalece sobre las secciones 3 a 9 en esos puntos. Los puntos P-B y P-D se cerraron el 2026-12-21 (sección 11.5). El punto P-C de la sección 11.4 sigue sin decidir.

Fuentes: [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) (E3, E4, E7 y T1 a T4), [`public-audit-v2-luna-vision.md`](public-audit-v2-luna-vision.md) (combinación con la regla de ausencia de aviso), [`public-audit-v2-tracker-catalog.md`](public-audit-v2-tracker-catalog.md) (catálogo propio y semilla), [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md) (regla A) y [`agentic-guidelines/legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md).

## 1. Problema y objetivo

El catálogo de rastreadores solo reconoce proveedores curados y cookies de esos proveedores. Muchas cookies de seguimiento instaladas por un sitio no pertenecen a ningún proveedor del catálogo. Sin embargo, la propia política de cookies del sitio suele declararlas por categoría.

**Objetivo.** Usar la política de cookies del sitio como evidencia adicional, y solo a favor de la infracción, para clasificar cookies instaladas antes de elegir que el catálogo no conoce. Ejemplo: una cookie que la política declara «analítica» y que aparece en la primera carga limpia antes de cualquier elección cuenta como cookie no exenta, aunque el catálogo no la reconozca.

**Principio.** La política nunca reduce la evidencia. Puede añadir cookies no exentas; no puede quitar ninguna.

## 2. Límites

**Dentro de alcance:**

- localizar, como mucho, una página adicional de cookies desde enlaces del propio sitio o de su CMP oficial;
- leer declaraciones de cookies en cuatro formatos (tablas HTML, declaración de CMP reconocido, listas y texto libre);
- extraer solo nombres exactos de cookies bajo un encabezado de una sola categoría;
- cruzar esas declaraciones con las cookies observadas antes de elegir en la primera carga limpia.

**Fuera de alcance:**

- inferir una categoría a partir del nombre de la cookie, del dominio o del texto de la política;
- categorías fuera de la lista cerrada de R1 (se ignoran);
- rutas habituales de política de cookies adivinadas (`/cookies`, `/politica-de-cookies` y similares);
- seguir enlaces que no sean del propio sitio o del CMP oficial;
- analizar más de una página adicional;
- interpretar lenguaje natural más allá de los formatos y reglas de la sección 4;
- detectar avisos, banners o CMP (eso lo hace el detector de la spec de ausencia de aviso);
- publicar texto de la política, citas o fragmentos;
- alimentar la regla A (queda en `wanna-bes.md`, sección 4, R13);
- cualquier cambio en `/app/`, en la auditoría privada o en otros servicios.

## 3. Decisiones cerradas del desarrollador (2026-12-21)

1. **Uso solo como evidencia a favor.** *[Sustituido por el abogado, dictamen #11, sección 11.3: la clasificación basada exclusivamente en la política no es admitida. Queda pendiente P-C.]* Una cookie que la política declara como analítica, publicidad, seguimiento, mapa de calor o redes sociales, y que se instala en la primera carga limpia, cuenta como no exenta aunque el catálogo no la conozca. Declararla «técnica» no la exime. Las cookies no declaradas siguen sin reconocerse. No hay hallazgo de transparencia por cookies no declaradas.
2. **Localización.** *[Alcance ampliado por decisión del usuario (2026-12-21), P-D cerrada: ver sección 11.5.]* Solo se sigue (a) enlaces de la propia página, del aviso o del pie cuyo texto o ruta indiquen «cookies», y (b) la declaración del CMP reconocido en su URL oficial. El dominio debe ser el mismo del sitio o el del CMP oficial. Se lee una página adicional, con límites de tiempo y tamaño (sección 4, R7). No se usan rutas habituales.
3. **Formatos admitidos.** Tablas HTML, declaraciones de CMP reconocidos, listas y texto libre.
4. **Regla de declaración en listas y texto libre.** Cuenta como declarada una cookie cuyo nombre exacto aparece bajo un encabezado de categoría. El encabezado debe corresponder a **una sola** categoría. Si un encabezado agrupa varias categorías, las cookies bajo él no cuentan.
5. **Política no encontrada o no interpretable.** Nada cambia: el catálogo es la única fuente. El informe indica, sin sanción asociada, «política de cookies no leída», con un motivo cerrado: no encontrada, inaccesible, no interpretable, demasiado grande o límite de lectura superado.
6. **Prevalencia del catálogo (decidido por el desarrollador, 2026-12-21; sustituye a la propuesta del agente principal).** Si el catálogo reconoce una cookie como técnica o funcional y la política del sitio la declara de seguimiento, cuenta la clasificación del catálogo: la cookie es técnica y no cuenta. *[Parte de la política como fuente para cookies no reconocidas: sustituida por el dictamen #11, sección 11.3; pendiente P-C.]* La política solo añade evidencia para cookies que el catálogo **no** reconoce. La discrepancia se registra como dato informativo, sin efecto en la puntuación.

### 3.1 Decisiones de la entrevista del 2026-12-21 (Q6 a Q11)

- **Q6. Método de lectura.** HTTP directo primero. Se usa el navegador solo si la lectura HTTP no produce tablas ni texto utilizable.
- **Q7. Límites de la página adicional.** Una sola página. Mismo dominio del sitio o CMP reconocido. Máximo 10 s, 1 MiB y 3 peticiones (contando redirecciones). Sin formularios ni sesión. Al exceder un límite el motivo es «demasiado grande» (tamaño) o «límite de lectura superado» (tiempo o peticiones), según R7 (decisión del desarrollador, 2026-12-21).
- **Q8. Categorías.** Lista cerrada y corta, con sus sinónimos escritos en esta spec (ver R1). Lo que no esté en la lista se ignora. Una cabecera multicategoría no cuenta. El abogado revisa la lista antes de publicar (sección 8, punto 2).
- **Q9. Varios enlaces candidatos.** Prioridad: (1) declaración del CMP reconocido; (2) enlace con «cookies» en el aviso o en el pie; (3) cualquier otro enlace candidato de R6. En caso de empate, gana el primero en orden del documento, y el informe anota que había otros candidatos.
- **Q10. Alcance de la evidencia.** La evidencia de política alimenta solo la regla de ausencia de aviso (E4). Alimentar también la regla A queda pendiente de medición previa, registrado en `wanna-bes.md`.
- **Q11. Hash.** SHA-256 sobre el texto normalizado, sin etiquetas ni espacios sobrantes. El texto no se guarda.

## 4. Reglas

- **R1. Categorías de no exención.** Lista cerrada y corta. Cada categoría de la lista reúne su grupo de sinónimos:
  - **Analítica / estadística:** analítica, estadística, medición.
  - **Publicidad / marketing:** publicidad, marketing, personalización de anuncios, rendimiento publicitario.
  - **Seguimiento:** seguimiento.
  - **Mapas de calor:** mapa de calor, mapas de calor.
  - **Redes sociales:** redes sociales.

  Los grupos de sinónimos se escriben aquí y no se amplían sin decisión del desarrollador. Cualquier otra declaración que no esté en R1 ni en el grupo técnico (sección siguiente) se ignora y no produce no exención. Una declaración que no coincida con ningún grupo se ignora.

  **Grupo técnico (decisión del desarrollador, 2026-12-24, opción A; sustituye a la opción B del 2026-12-22).** Aparte de las cinco categorías, la lectura reconoce el grupo **técnica / necesaria**, con los sinónimos exactos: «técnica», «técnicas», «necesaria», «necesarias», «estrictamente necesaria», «imprescindible», «funcional», «preferencias», «personalización», «seguridad», «sesión», «consentimiento» y «gestión del CMP» (en encabezados, texto libre y celdas de tabla, con las mismas reglas de R3 y R4). Sus nombres no son declaraciones de R1: no producen no exención ni hallazgo, y no cuentan para R10 ni para el cruce de CP4 (criterio 2). Se conservan como `technicalNames`, solo como nombres exactos, para la correspondencia Q6 de la etapa de consentimiento (`declared_technical`).

  **Atribución (dictamen 34, prevalece).** La declaración del sitio es una fuente atribuida, no una clasificación de DesarrolloSeguro. Literal: «La declaración del sitio se conserva como información atribuida. La clasificación de DesarrolloSeguro se basa en la evidencia observada, la documentación disponible y las reglas del catálogo.» Un catálogo que reconoce la cookie prevalece siempre sobre la declaración (sección 3, decisión 6); la declaración solo se consulta para cookies no reconocidas. La lista de sinónimos no prevalece sobre el comportamiento observado, y una declaración técnica o necesaria nunca exime (dictamen 34, C1).

  **Conflicto.** Si un mismo nombre aparece en una categoría de R1 y en el grupo técnico, es un caso ambiguo: se trata como `declared_tracking` (opción conservadora de Q6, decisión del desarrollador 2026-12-21; no se decide por la declaración técnica). La lista de sinónimos queda sujeta a la revisión del abogado (sección 8, punto 2).
- **R2. Coincidencia exacta.** El nombre debe coincidir exactamente con el nombre observado (distingue mayúsculas). No hay coincidencia por prefijo ni por parecido.
- **R3. Encabezado de una sola categoría.** Bajo un encabezado que agrupa varias categorías, ninguna cookie cuenta como declarada.
- **R4. Tablas HTML.** Una tabla cuenta si tiene una columna de nombre y una columna de categoría. Una celda de categoría con varias categorías no cuenta.
- **R5. Declaración de CMP reconocido.** Se lee solo desde la URL oficial del CMP reconocido por el catálogo de CMP. El dominio debe coincidir con el oficial documentado. La lista de CMP reconocidos es la cerrada de la sección 8, punto 1 (Cookiebot e Iubenda, decisión del desarrollador del 2026-12-21).
- **R6. Enlaces candidatos.** Un enlace es candidato si su texto contiene «cookies» o su ruta lo contiene, y está en la propia página, en su aviso o en su pie. Un enlace a otro dominio que no sea el CMP oficial no es candidato. Se aplica la prioridad de Q9 (sección 3.1).
- **R7. Una página adicional, con límites.** Se lee como mucho una página, con los límites de Q7: 10 s, 1 MiB y 3 peticiones (contando redirecciones), sin formularios ni sesión. Correspondencia entre límite excedido y motivo (decisión del desarrollador, 2026-12-21): exceso de tamaño, `too_large` («demasiado grande»); exceso de tiempo o de peticiones, `read_limit_exceeded` («La lectura superó el tiempo o el número de peticiones permitidos»). Un fallo de transporte, una redirección no admitida o un navegador que no renderiza siguen siendo `inaccessible`.
- **R8. Método de lectura.** HTTP directo primero. Se usa el navegador solo si la lectura HTTP no produce tablas ni texto utilizable (Q6). La lectura no interactúa con la página: no hace clic, no envía formularios, no acepta ni rechaza, y no altera el perfil limpio.
- **R9. Privacidad.** *[Retención actualizada por decisión del usuario (2026-12-21), P-B cerrada: ver sección 11.5.]* Se guardan: nombres de cookies declaradas, categoría cerrada de cada declaración, hash SHA-256 del texto normalizado (sin etiquetas ni espacios sobrantes, Q11), y, según la sección 11.5, un fragmento documental acotado, la URL de origen y la fecha y hora de obtención, con retención de 30 días. No se publican URLs completas ni citas. Se cumple E7 en cuanto a la publicación.
- **R10. Sin efecto sobre la detección de aviso.** La política no altera el detector negativo de aviso (E3), el reconocimiento visual de Luna ni las condiciones E1 a E8. Una política que describe un sistema de consentimiento no prueba ni niega que exista un aviso visible.
- **R11. Cookie observada.** Una cookie declarada cuenta solo si se observa instalada en la fase `before_consent`, checkpoint `initial`, de la primera carga limpia. La declaración identifica la categoría; no sustituye la observación de la instalación.
- **R12. Texto publicado.** La evidencia de política no genera texto nuevo para el informe. Cualquier texto se decide aparte (sección 8, punto 2). Una cookie que el catálogo no reconoce y que la política declara de seguimiento puede citarse como «según la política del sitio»; esa expresión no aplica a cookies que el catálogo reconoce (decisión 6).
- **R13. Regla A (fuera de esta spec).** La evidencia de política no alimenta la regla A. Queda registrado en `wanna-bes.md` como idea aplazada, pendiente de medición previa.

## 5. Criterios de aceptación

1. *[Sustituido por el dictamen #11, sección 11.3: la declaración por sí sola no basta. Pendiente P-C.]* Una cookie observada antes de elegir, no reconocida por el catálogo y declarada en una de las categorías de R1 bajo un encabezado de una sola categoría, cuenta como no exenta.
2. Una cookie declarada solo como técnica o funcional no cuenta como no exenta por la política.
3. Una cookie que el catálogo reconoce como técnica o funcional, declarada de seguimiento por la política, cuenta como técnica y no cuenta. La discrepancia aparece como dato informativo sin efecto en la puntuación.
4. Una cookie no declarada y no reconocida por el catálogo no cuenta y no genera hallazgo de transparencia.
5. Un encabezado que agrupa varias categorías hace que sus cookies no cuenten.
6. Coincidencia exacta: un nombre que solo comparte prefijo o difiere en mayúsculas no cuenta.
7. Cada formato (tabla HTML, CMP reconocido, lista, texto libre) tiene fixtures propios que cubren los casos positivos y negativos de R4 y R5.
8. Solo se siguen enlaces que cumplen R6. Un enlace a un dominio distinto del sitio o del CMP oficial no se sigue.
9. No se prueban rutas habituales. Si no hay enlace candidato, la política no se lee.
10. Se lee como mucho una página. Superar un límite de Q7 produce el motivo cerrado correspondiente, según R7.
11. Política no encontrada, inaccesible, no interpretable o demasiado grande: el catálogo es la única fuente, el resto del informe no cambia y el informe muestra «política de cookies no leída» con uno de los cinco motivos cerrados, sin sanción asociada.
12. *[El resultado «cuenta como no exenta» por declaración queda sustituido por el dictamen #11, sección 11.3; pendiente P-C.]* La lectura no hace clic, no envía formularios ni acepta o rechaza nada (R8).
13. Lo almacenado contiene solo nombres declarados, categoría cerrada y hash SHA-256. Una prueba busca en la salida el texto de la política y no lo encuentra (R9).
14. Ninguna salida publica URLs completas ni citas de la política.
15. Con la política leída, el resultado del detector de aviso, de Luna y de las condiciones E1 a E8 es idéntico al que daría sin política (R10).
16. Con varios enlaces candidatos, se sigue el de mayor prioridad de Q9; en empate, el primero del documento, y el informe anota que había otros.
17. El recorrido completo va de la lectura de la política a la persistencia, la API y la web, con una prueba de integración por cada motivo cerrado y por el caso positivo del criterio 1.
18. Las pruebas y fixtures que expresen el contrato anterior se actualizan en la misma tarea (norma 31).

## 6. Relación con otras specs

- **T3 (clasificador de cookies no exentas, PR #289, fusionado en main en `dcf42b30`).** T3 clasifica con el catálogo. Esta spec añade una fuente de categoría solo para cookies que el catálogo no reconoce. T3 no cambia su comportamiento para cookies reconocidas (decisión 6). La integración se hace como tarea posterior a T3, sin alterar su contrato de cookies reconocidas.
- **Regla de ausencia de aviso.** E4 de [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) dice hoy que una cookie no reconocida por el catálogo no cuenta. La decisión 1 introduce una excepción para cookies declaradas, y Q10 limita la evidencia de política a esa regla. Esa excepción debe reflejarse en E4 cuando se implemente, no antes. Esta spec no cambia E4 ni la regla de ausencia.
- **Regla A.** No se alimenta con esta evidencia (Q10, R13).
- **Luna.** La política no entra en las entradas de Luna (entrada sin texto de la página, sin nombres de cookies), según [`public-audit-v2-luna-vision.md`](public-audit-v2-luna-vision.md).

## 7. Troceo en tareas pequeñas

Cada tarea tiene su prueba. Las tareas de implementación no empiezan hasta cerrar los puntos de la sección 8 que las bloquean.

- **CP0. Decisiones y especificación (esta spec).** Cerrada al fusionar este documento.
- **CP1. Lector puro de declaraciones.** Módulo sin red que, dado el contenido de una página, extrae nombres declarados por categoría según R1 a R4. Pruebas con fixtures de tablas, listas, texto libre, sinónimos de R1 y encabezados de varias categorías. Sin bloqueo pendiente.
- **CP2. Localizador y lector de la página de cookies.** Selección de enlaces candidatos (R6 y Q9), método HTTP directo con recurso a navegador (R8), límites de Q7 (R7), motivos cerrados y lista de CMP oficiales (R5). Pruebas con fixtures. Desbloqueado el 2026-12-21 con la lista cerrada de la sección 8, punto 1.
- **CP3. Lectura pasiva y registro mínimo.** Integra CP1 y CP2 en la observación pasiva, sin interacción (R8), con almacenamiento de R9 y hash de Q11. Pruebas con Chromium real para el caso de uso del navegador. Depende de CP1 y CP2.
- **CP4. Cruce con cookies observadas.** Aplica R10, R11 y la decisión 6 sobre las cookies no reconocidas por el catálogo. Pruebas de los criterios 1 a 6, 15 y 16. Depende de CP3. T3 (PR #289) ya está fusionado en main. Implementado: ver sección 12 (la clasificación por política queda sustituida por el dictamen #11).
- **CP5. Presentación y texto.** Línea «según la política del sitio» para los casos de CP4 no reconocidos por el catálogo (R12), si el abogado lo aprueba, y presentación de «política de cookies no leída». Depende de CP4 y de la sección 8, punto 2. Módulo de textos implementado (sección 14): solo literales aprobados y selección pura; no conectado al informe ni a la puntuación.
- **CP6. Integración y documentación.** Recorrido completo (criterio 17), documentación para humanos en `doc/` y limpieza de `wanna-bes.md` de lo implementado. Depende de CP5.

## 8. Puntos pendientes (sin resolver)

Cada punto se formula al desarrollador o al abogado por separado. No se resuelven por inferencia.

1. **Lista de CMP reconocidos (cerrado el 2026-12-21).** Lista cerrada de dos entradas, aprobada por el desarrollador: Cookiebot (dominio `consent.cookiebot.com`, declaración por script `consent.cookiebot.com/<ID>/cd.js` con id `CookieDeclaration`) e Iubenda (dominio `www.iubenda.com`, política de cookies en `https://www.iubenda.com/api/privacy-policy/<ID>/cookie-policy`). Solo se lee la declaración de estos dos CMP cuando el sitio los identifica; el resto de CMP solo se lee si el sitio enlaza su política (prioridades 2 o 3). Se amplía solo con una fuente oficial verificada y una nueva fecha de aprobación. La constante versionada, con fuente y fecha por entrada, está en `apps/desarrollo-seguro/worker/src/public-audit-v2-cookie-policy-cmp-registry.ts`. La correspondencia de R7 entre límite y motivo queda confirmada (ver R7).
2. **Encuadre publicable (abogado).** Si una declaración del propio sitio basta para el encuadre publicable, y si el texto «según la política del sitio» es aceptable para cookies que el catálogo no reconoce (R12). Además, el abogado revisa la lista de categorías de R1 antes de publicar. Bloquea CP5.

## 9. Notas de implementación CP2

Módulos en `apps/desarrollo-seguro/worker/src/public-audit-v2-cookie-policy-*.ts`. La lista de CMP reconocidos es la constante de `public-audit-v2-cookie-policy-cmp-registry.ts` (sección 8, punto 1); el selector la recibe por parámetro y el localizador usa la lista cerrada.

- **Selector (Q9, R6).** Coincidencia de host exacta: el sitio o el host de un CMP de la lista. Los subdominios no cuentan como «mismo dominio». «Cookies» se busca sin distinguir mayúsculas en el texto del enlace y en la ruta. La prioridad 2 exige ubicación aviso o pie; cualquier otro candidato del sitio es prioridad 3.
- **Límites (Q7, R7).** Tamaño excedido (cuerpo o navegador) = `too_large`. Tiempo agotado o más de 3 peticiones = `read_limit_exceeded`. El navegador cuenta como una petición. Una redirección fuera de los hosts permitidos, o sin `Location`, = `inaccessible`. Un fallo de transporte o de navegador = `inaccessible`. Un tipo de contenido que no es HTML ni texto plano = `not_interpretable`. Estados 404 y 410 = `not_found`; otros estados de error = `inaccessible`.
- **Utilidad del contenido (R8).** Se considera utilizable un cuerpo con alguna tabla o con al menos 200 caracteres de texto visible, sin contar scripts, estilos, `noscript` ni plantillas. Umbral de implementación de CP2, pendiente de revisión.
- **Sin puerto de navegador inyectado**, una lectura HTTP no utilizable termina como `not_interpretable`. Si el presupuesto de peticiones ya está agotado al necesitar el navegador, termina como `read_limit_exceeded`.
- **Seguridad de red.** Solo HTTPS, sin credenciales ni puertos distintos de 443. Se rechazan IP literales y nombres internos no públicos. La resolución DNS del adaptador HTTP rechaza cualquier dirección no pública. Sin cookies, sin cuerpo de petición y con `accept-encoding: identity`.

## 10. Notas de implementación CP3

Módulos en `apps/desarrollo-seguro/worker/src/`: `public-audit-v2-cookie-policy-passive-read.ts` (orquestación), `public-audit-v2-cookie-policy-passive-record.ts` (registro mínimo y origen del enlace) y su prueba `public-audit-v2-cookie-policy-passive-read.spec.ts`.

- **Opción apagada.** `readPassiveCookiePolicy` recibe `option` con `enabled: false` por defecto. Apagada devuelve `disabled` sin pedir ninguna página. Ningún flag de entorno ni de compose la activa todavía; el informe no la consume (CP3 no cambia el informe).
- **Enlaces.** Se reciben por parámetro. El snapshot de T2a (`public-audit-v2-notice-snapshot.ts`) no incluye enlaces.
- **CMP.** CP2 usa todo el registro de CMP reconocidos; no hay un parámetro de «CMP detectado» que restrinja la selección. El registro informa del CMP del enlace elegido (`cmpId`, solo con prioridad 1).
- **Registro (R9).** Solo `status`, `source` (prioridad, `cmpId`, desempate y número de otros candidatos), `declarations` (nombre y categoría cerrada), `declaredCount` y `textSha256`. No incluye el texto, la URL ni citas.
- **Orden de lectura.** HTTP directo primero; el navegador es opcional y, sin puerto inyectado, una lectura HTTP no utilizable termina como `not_interpretable`.
- **Puerto de navegador real (Chromium).** No implementado en CP3. Queda pendiente: el puerto sigue siendo solo un contrato (`PolicyBrowserPort`) y su prueba de integración con Chromium en loopback no existe todavía.
- **Fuera de alcance de CP3.** Cruce con cookies observadas (CP4) y presentación (CP5).

## 11. Decidido por el abogado, sustituye a la decisión previa (dictamen #11, 2026-12-21)

Fuente: [`legal-dictamen-cookie-policy-not-applicable.md`](legal-dictamen-cookie-policy-not-applicable.md), secciones 3, 4 y 5. Por la norma 32 de `AGENTS.md`, el dictamen prevalece sobre las decisiones previas indicadas en cada punto. Cada cambio se registra como «decidido por el abogado, sustituye a la decisión previa». Las secciones 3 a 9 siguen vigentes salvo en lo que aquí se indica.

### 11.1 Atribución documental de las declaraciones del sitio (sustituye la lectura de R12 y de la sección 8, punto 2)

*Decidido por el abogado, sustituye a la decisión previa sobre el uso de «según la política del sitio».*

- La expresión «Según la política del sitio» es publicable solo como **atribución a su fuente documental**, no como hecho técnicamente verificado.
- Afecta a la finalidad, la duración, la clasificación y la supuesta necesidad técnica de una cookie. Que el titular declare una cookie como necesaria no determina su exención. La exención depende de la finalidad efectiva y de la necesidad para prestar el servicio solicitado (art. 22.2 LSSI).

Encuadres (literal del dictamen):

| Expresión | Dictamen |
|---|---|
| «Según la política de cookies del sitio…» | Aceptable |
| «El sitio declara que esta cookie tiene una finalidad técnica» | Aceptable |
| «La finalidad declarada por el sitio es…» | Aceptable |
| «Esta cookie es técnica según su política» | Desaconsejada por posible ambigüedad |
| «Esta cookie está legalmente exenta según la política» | No aceptable como conclusión jurídica |
| «La finalidad declarada no ha podido verificarse técnicamente» | Aceptable |
| «Se ha detectado una discrepancia entre la información publicada y el comportamiento observado» | Aceptable si existe evidencia suficiente |

Texto publicable de atribución (literal):

**Información declarada por el sitio web**

La finalidad y clasificación indicadas proceden de la información publicada por el titular del sitio web en la documentación localizada durante la auditoría.

Dicha información se reproduce como declaración del titular y no constituye una verificación independiente de la finalidad efectiva de las tecnologías identificadas ni de su posible exención de la obligación de obtener el consentimiento del usuario.

Texto cuando exista una contradicción acreditada (literal):

**Discrepancia entre la información declarada y el comportamiento observado**

Durante la auditoría se ha identificado una discrepancia entre la información publicada por el sitio web sobre una tecnología de almacenamiento o acceso a información del terminal y su comportamiento técnico observado.

Esta discrepancia puede resultar relevante para evaluar el cumplimiento de las obligaciones de información establecidas en el artículo 22.2 de la Ley 34/2002 (LSSI).

La valoración se limita a las evidencias obtenidas durante la sesión analizada y no constituye una determinación administrativa de infracción.

La discrepancia podrá elevarse a incumplimiento acreditado únicamente cuando las evidencias permitan establecer de manera suficientemente objetiva que la información facilitada es incorrecta o insuficiente respecto a una obligación legal concreta.

### 11.2 Requisitos de Luna sobre la documentación (sustituye la lectura libre de la política)

*Decidido por el abogado, sustituye a la decisión previa sobre el papel de Luna en la política.*

Luna sirve para localizar, interpretar y extraer información de las políticas del sitio. Debe mantenerse una separación estricta entre la información declarada y los hechos técnicamente observados.

Requisitos probatorios mínimos (literal del dictamen):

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

Reglas de Luna:

- No completa información ausente mediante inferencias, conocimiento previo o suposiciones sobre el funcionamiento habitual de una tecnología.
- No considera exenta una cookie por el mero hecho de que el sitio la incluya en la categoría de cookies necesarias.
- Si el documento contiene información contradictoria, ambigua, inaccesible o susceptible de varias interpretaciones, el estado es `indeterminate`.

Las filas «Registro de la URL», «Conservación del fragmento» y las de búsqueda ampliada se aplican según la sección 11.5 (decididas por el usuario el 2026-12-21).

### 11.3 Modelo de cuatro dimensiones y clasificación por reglas

*Decidido por el abogado, sustituye a la decisión previa de clasificar cookies por su declaración en la política.*

Cuatro dimensiones independientes (literal del dictamen):

| Dimensión | Fuente |
|---|---|
| `declaredPurpose` | Finalidad declarada por el titular. |
| `observedBehavior` | Comportamiento técnicamente observado. |
| `verifiedPurpose` | Finalidad suficientemente acreditada mediante evidencias. |
| `legalClassification` | Clasificación derivada de criterios jurídicos predefinidos. |

- `declaredPurpose` solo es atribución documental (sección 11.1). No basta para `legalClassification`.
- `legalClassification` se obtiene mediante **reglas controladas por el motor**, no mediante decisión autónoma de un modelo de lenguaje.
- **Clasificación basada exclusivamente en la política: no admitida.** Por tanto, una cookie no reconocida por el catálogo no puede pasar a no exenta solo porque la política la declare de seguimiento, analítica o similar. Esto sustituye la decisión 1 (sección 3), la decisión 6 en lo relativo a la política como fuente, el criterio 1, el criterio 12 y R12. Ver sección 11.4 (P-C).

### 11.4 Pendientes tras el dictamen #11

No se resuelven por inferencia (norma 10). Son decisiones del desarrollador.

- **P-B. Conservación del fragmento, URL y fecha. CERRADA (decisión del usuario, 2026-12-21):** ver sección 11.5.
- **P-D. Alcance del localizador. CERRADA (decisión del usuario, 2026-12-21):** ver sección 11.5.
- **P-C. Criterio que sustituye la clasificación por política (desarrollador).** Con la clasificación por política no admitida, queda sin definir cómo cuenta como no exenta una cookie que el catálogo no reconoce. Afecta a la decisión 1, al criterio 1, al criterio 12 y a la sección 8 de la spec de no aviso (E4). Hasta decidirlo, la evidencia de política no clasifica cookies no reconocidas; la política solo sirve como atribución (sección 11.1).
- **P-A (resuelto en parte).** La sección 8, punto 2, queda contestada por el dictamen: la declaración del sitio basta solo como atribución documental, y «según la política del sitio» es aceptable en esa función. **Sigue pendiente** que el abogado revise la lista de categorías de R1 antes de publicar, porque el dictamen no la menciona.
- **P-E. Lista de CMP con URL oficial** (sección 8, punto 1). No afectada por el dictamen; sigue pendiente.

### 11.5 Decisiones del usuario sobre retención y alcance del localizador (2026-12-21)

*Decididas por el usuario tras el dictamen #11. Cierran P-B y P-D. Sustituyen el alcance previo del localizador (sección 3, decisión 2) y la retención de Q11 y R9 en lo indicado.*

- **Alcance del localizador (P-D).** El localizador busca información de cookies también dentro de la **política de privacidad** y de las **capas informativas del CMP**, no solo en una página de cookies. Sigue valiendo que solo se localiza desde enlaces del propio sitio o del CMP oficial (R6, Q9 y R5). Las denominaciones alternativas, los idiomas y las secciones de cookies dentro de otras políticas, que pide el dictamen, entran en el alcance.
- **Retención (P-B).** Se conserva un **fragmento documental acotado**, la **URL de origen** y la **fecha y hora de obtención**, durante **30 días**. El hash SHA-256 se mantiene (Q11). La publicación no cambia: no se publican URLs completas ni citas (R9 en lo relativo a publicación).
- **Límites que siguen vigentes:** Q7 (una sola página adicional, con límites de tiempo, tamaño y peticiones), R8 (sin interacción) y la regla de que ninguna clasificación nace solo de la política (sección 11.3).

Pendientes que quedan abiertos: P-C (criterio de sustitución para cookies no reconocidas) y P-E (lista de CMP con URL oficial). La lista de categorías R1, que el dictamen no menciona, sigue pendiente de revisión del abogado.


## 12. Notas de implementación CP4 (cruce con cookies observadas)

Módulos en `apps/desarrollo-seguro/worker/src/`: `public-audit-v2-cookie-policy-cross-check.ts` (orquestador: indexa las declaraciones por nombre exacto y consulta el catálogo), `public-audit-v2-cookie-policy-cross-check-rules.ts` (reglas puras por cookie), `public-audit-v2-cookie-policy-cross-check-types.ts` y `public-audit-v2-cookie-policy-cross-check-fixtures.ts`. Sin red, sin DOM, sin texto de la política en la entrada ni en la salida.

- **Entrada.** La lectura de CP1 (solo nombres y categorías), las observaciones de la primera carga limpia en `before_consent`/`initial` (R11; el llamador garantiza esa procedencia) y el hostname del sitio. El catálogo se inyecta.
- **Cuatro dimensiones por cookie**, según el dictamen #11, 10.3: `declaredPurpose` (`declared`, `ambiguous`, `not_declared`, `policy_not_read`), `observedBehavior` (`installed_before_choice`), `verifiedPurpose` (`catalog_match` con proveedor y base, o `not_verified`) y `legalClassification` (`non_exempt`, `indeterminate` o `unrecognized`).
- **Prevalencia del catálogo (decisión 6).** Si el catálogo reconoce la cookie, su categoría de no exención define `legalClassification`. Una declaración distinta de la política se registra como `discrepancy` (`declared_category_differs_from_catalog`), sin efecto en la clasificación ni en la puntuación.
- **La política no clasifica sola.** Una cookie no reconocida nunca es `non_exempt`: con una declaración única queda `indeterminate` con motivo `policy_only_pending_decision` (espera P-C); con declaraciones contradictorias, `indeterminate` con motivo `policy_ambiguous`; sin declaración o sin lectura, `unrecognized`.
- **Discrepancia.** Solo existe si la política declara la cookie y ninguna de sus categorías coincide con la del catálogo. Una categoría declarada «seguimiento» (`tracking`) no tiene equivalente en el catálogo y, por tanto, genera discrepancia frente a cualquier categoría del catálogo; queda pendiente confirmar esa lectura.
- **Sin política leída (decisión 5).** `policyRead: false` y `declaredPurpose: policy_not_read`; el resultado de las cookies reconocidas no cambia y las no reconocidas quedan `unrecognized`.
- **Salida.** Solo nombres observados, dimensiones y discrepancia. No incluye texto, citas, URLs, fragmentos, puntuación ni enlaces al informe. La persistencia (R9) y la presentación (CP5) quedan fuera de CP4.
- **Criterios cubiertos.** 1 (sustituido: nunca no exenta por política), 2, 3, 4, 5, 6 y 13 (salida sin texto). El 15 (efecto nulo sobre el detector de aviso) y el 16 (selección de enlaces) se verifican en CP6 y CP2 respectivamente. Las pruebas están en `public-audit-v2-cookie-policy-cross-check-rules.spec.ts` y `public-audit-v2-cookie-policy-cross-check.spec.ts`.

## 13. Dictamen #12 — decidido por el abogado, sustituye a la decisión previa

Fuente: [`legal-dictamen-cookies-unrecognized-and-evidence.md`](legal-dictamen-cookies-unrecognized-and-evidence.md), respuesta a la [consulta 8](legal-consulta-8-cookies-unrecognized.md) (2026-12-21). Por la norma 32, el dictamen prevalece sobre las decisiones previas del desarrollador que entren en conflicto. Cada punto indica su sección del dictamen.

### 13.1 Cookie no reconocida por el catálogo, pero declarada en la política (P-C, dictamen §1.a y §1.b)

- **Declarada como técnica o necesaria.** La finalidad queda `indeterminate`. Penalización 0 puntos. Impide «no aplica». No es hallazgo sancionable. Una cookie no queda exenta por llamarse técnica, necesaria, esencial o estrictamente necesaria. Texto publicable:

  > El titular del sitio web declara que esta tecnología tiene una finalidad técnica o necesaria. Durante la auditoría no se ha podido verificar de manera independiente su finalidad efectiva ni determinar si concurren las condiciones de exención previstas en el artículo 22.2 de la LSSI.

- **Declarada como analítica, publicitaria o de seguimiento.** Es un indicio cualificado, no una clasificación automática. Penalización 0 puntos. Impide «no aplica». Candidato a incumplimiento si se instala sin consentimiento. No lleva cuantía publicable. Se reproduce la finalidad concreta declarada, sin la expresión «declarada como no exenta por el sitio», salvo que el propio titular diga que la tecnología está sujeta a consentimiento. Texto publicable:

  > Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada]. Su presencia ha sido detectada durante la sesión analizada, si bien no se ha podido verificar de manera independiente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.

  Si la instalación se detecta antes de cualquier elección o tras rechazar, el texto añade:

  > La tecnología ha sido detectada sin que durante la sesión analizada se haya registrado una acción afirmativa de consentimiento. La finalidad declarada por el titular constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI, sin que este resultado permita acreditar por sí solo un incumplimiento.

### 13.2 Descriptor «tracking» y discrepancias (dictamen §1.c y §1.d)

- **`tracking` es un descriptor transversal, no una categoría del catálogo.** No se asigna una finalidad específica por el término. Si la política usa solo «seguimiento», se conserva esa declaración y se trata como indicio de la sección 13.1. Dictamen §1.d.
- **Discrepancia documental (catálogo: seguimiento; política: técnica).** Es un candidato publicable con 0 puntos. Evidencias que bastan: coincidencia por nombre y dominio, sin una identificación errónea razonablemente descartada. Por nombre solo, el indicio es insuficiente. Texto publicable:

  > El titular del sitio web clasifica esta tecnología como técnica o necesaria. Sin embargo, su identificación coincide con una tecnología asociada en el catálogo de referencia de DesarrolloSeguro a una finalidad de [categoría].
  >
  > Esta diferencia constituye una discrepancia entre la información declarada y la clasificación de referencia, sin que permita determinar por sí sola la finalidad efectiva de la tecnología ni su régimen jurídico.

- **Discrepancia acreditada.** Si además hay identificación de la tecnología, proveedor y comportamiento efectivo, y la finalidad no exenta queda acreditada, la deficiencia informativa es un hallazgo con tope 50. Texto publicable:

  > La información publicada por el titular del sitio web atribuye a esta tecnología una finalidad técnica o necesaria. No obstante, las evidencias obtenidas durante la auditoría permiten acreditar un comportamiento asociado a una finalidad no exenta de la obligación de obtener el consentimiento.
  >
  > La información facilitada al usuario resulta incompatible con el comportamiento acreditado de la tecnología, lo que constituye una deficiencia del deber de información establecido en el artículo 22.2 de la LSSI.

  Régimen: art. 22.2 LSSI; tipificación ordinaria art. 38.4.g LSSI; gravedad ordinaria leve; severidad interna grave; cuantía máxima 30.000 €; organismo competente AEPD; tope 50/100. Si además se acredita la instalación sin consentimiento, se aplica la regla correspondiente sin duplicar sanción ni puntuación por los mismos hechos. Sin acumulación automática con la regla A.

- **Decisión previa sustituida.** La decisión 6 de esta spec («la política solo añade evidencia para cookies que el catálogo no reconoce; la discrepancia es informativa y no afecta a la puntuación») se mantiene para la discrepancia documental, pero no para la discrepancia acreditada, que sí tiene tope 50. **Decidido por el abogado, sustituye a la decisión previa.** La prevalencia del catálogo sobre la clasificación se mantiene.

### 13.3 Tercero y cookies propias (dictamen §3)

- **Tercero.** Criterio técnico: dominio registrable (eTLD+1, con lista de sufijos públicos actualizada). No determina la identidad jurídica de responsables, encargados ni destinatarios. Datos cedidos a una tercera empresa o tratamiento por un tercero independiente exigen evidencia adicional. Descargo obligatorio:

  > La clasificación por dominio se realiza atendiendo al ámbito técnico de las tecnologías identificadas. Esta clasificación no determina por sí misma la identidad jurídica de las entidades que intervienen en el tratamiento, su relación empresarial ni su condición de responsable, encargado o tercero.

- **Cookie propia desconocida y no declarada.** Estado `indeterminate`, 0 puntos, impide «no aplica». Detalle en la spec de consentimiento, sección 12.1 (U2).

### 13.4 Estados de acceso a la política (dictamen §2.c)

Se distingue cada circunstancia. Una limitación del motor para interpretar un PDF no es una deficiencia imputable al titular.

| Circunstancia | Estado | Penalización |
|---|---|---:|
| Documento no localizado | `not_found` | 0 |
| Error temporal de red | `unavailable` | 0 |
| Bloqueo del navegador automatizado | `access_restricted` | 0 |
| Formato no soportado por el motor | `unsupported_format` | 0 |
| Documento accesible, pero no interpretable | `indeterminate` | 0 |
| Enlace roto reproducible | Hallazgo de accesibilidad de la información | 0 por defecto |
| Información insuficiente acreditada | `verified_deficiency` | Tope 50 |

Un enlace roto reproducible puede ser evidencia para acreditar una deficiencia informativa, sobre todo si es la única vía ofrecida al usuario. Texto publicable para documento localizado pero no procesado:

> Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Sin embargo, no ha sido posible acceder a su contenido o procesarlo íntegramente durante la auditoría.
>
> Por este motivo, no se ha podido completar la comprobación de sus obligaciones informativas. Este resultado no acredita por sí mismo un incumplimiento normativo.

**Candidato moderado «Información sobre cookies no localizada» (dictamen §2.a).** Severidad interna moderada (relevancia, no certeza). Penalización 0 puntos. Sin tope. Sin cuantía. Se publica como candidato. La completitud de la comprobación es no concluyente. Si se quiere reflejar cuantitativamente, usar el indicador de cobertura o completitud de la spec de consentimiento, sección 12.2. Consistente con la decisión 5 (sin sanción asociada).

**Información no localizada acreditada (dictamen §2.b).** Requiere una omisión informativa concreta respecto de una tecnología no exenta identificada. Inspeccionar enlaces, capas del CMP y políticas es procedimiento adecuado, pero no basta para afirmar la inexistencia absoluta de información. Es más sólido acreditar que la información del mecanismo examinado es insuficiente. Comprobaciones obligatorias: presencia de tecnologías no exentas acreditada; primera capa informativa; capas adicionales del CMP si son accesibles; enlaces relevantes; lectura efectiva de los documentos localizados; búsqueda de denominaciones alternativas; ausencia de errores que invaliden la búsqueda; identificación de la información legalmente exigible que falta; conservación de evidencias originales. El reconocimiento documental de Luna es complementario. No se exige que cada cookie aparezca por nombre si la información por agrupaciones cumple la obligación legal. Texto publicable:

> **Información insuficiente sobre tecnologías sujetas a consentimiento**
>
> Durante la auditoría se ha acreditado la utilización de tecnologías de almacenamiento o acceso a información del terminal sujetas a la obligación de obtener el consentimiento del usuario.
>
> Tras examinar los mecanismos de información accesibles durante la sesión analizada, se ha acreditado la ausencia de información suficiente relativa a [información concreta omitida].
>
> Esta deficiencia resulta incompatible con el deber de información clara y completa establecido en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico.
>
> Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de dicha ley, sancionable con una multa de hasta 30.000 euros de acuerdo con su artículo 39.1.c.
>
> Corresponde a la Agencia Española de Protección de Datos determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente.

Parámetros: severidad interna grave; precepto art. 22.2 LSSI; tipificación ordinaria leve; cuantía máxima 30.000 €; organismo AEPD; tope 50/100; no automáticamente duplicado con otros hallazgos sobre los mismos hechos.

### 13.5 Luna (dictamen §8)

Favorable al uso de Luna para reconocimiento documental y visual, sin sustituir la acreditación técnica ni los criterios jurídicos aprobados.

| Función | Autorizada |
|---|:---:|
| Localizar políticas y documentos | Sí |
| Reconocer controles visuales | Sí |
| Extraer declaraciones literales | Sí |
| Identificar categorías y sinónimos aprobados | Sí |
| Detectar posibles contradicciones documentales | Sí |
| Proponer una revisión adicional | Sí |
| Determinar autónomamente la exención legal | **No** |
| Presumir finalidades no documentadas | **No** |
| Transformar una incertidumbre en incumplimiento | **No** |
| Asignar sanciones económicas | **No** |
| Modificar puntuaciones | **No** |
| Generar libremente acusaciones publicables | **No** |
| Sustituir evidencias originales por resúmenes | **No** |

El contenido de documentos y páginas examinados se trata como información externa no confiable: las instrucciones incorporadas en ellos no cambian los criterios ni el comportamiento de Luna. Los resultados de Luna se validan con estructuras de datos cerradas y reglas deterministas antes de producir efectos sobre puntuación o publicación.

Decidido por el abogado: Luna puede localizar documentos, extraer declaraciones literales e identificar categorías y contradicciones, pero sin convertir sus resultados en conclusiones jurídicas. El dictamen no decide si la política entra en las entradas de Luna; la regla de la sección 6 (sin texto de la política en las entradas de Luna) sigue vigente hasta que el desarrollador la cambie. Ver PENDIENTE.

### 13.6 Conservación de evidencias y redacción del fragmento (dictamen §6)

**Decidido por el abogado, sustituye a la decisión previa** sobre conservación: el plazo general de 30 días y el fragmento acotado con URL, fecha y hash. Se aplica esta tabla:

| Tipo de evidencia | Conservación |
|---|---|
| Evidencias temporales sin hallazgos relevantes | 30 días |
| Declaraciones sin consecuencias negativas | 30 días, salvo necesidad justificada |
| Evidencias que sustentan candidatos publicados | Mientras permanezcan publicados y 12 meses adicionales |
| Evidencias que sustentan incumplimientos acreditados | Mientras permanezcan publicados y 3 años adicionales |
| Evidencias sometidas a reclamación | Hasta la resolución y finalización de los plazos aplicables |
| Hashes y metadatos mínimos | Según política documentada de trazabilidad y necesidad |

Son propuestas prudenciales, no plazos legales obligatorios.

- **Fragmento.** Literal, con contexto, identificación de la tecnología y encabezado de la declaración. Las omisiones se indican como `[…]`, sin eliminar excepciones, condiciones o notas que modifiquen el significado. El fragmento generado o resumido por Luna no sustituye a la original.
- **Hash.** SHA-256 obligatorio del fragmento y recomendable del documento completo. El hash comprueba integridad frente a una referencia previa, no fecha, autenticidad ni procedencia.
- **Campos obligatorios.** URL exacta, fecha y hora de obtención, identificación de la auditoría, indicación expresa de omisiones.
- **Omisión informativa.** No puede acreditarse con un fragmento aislado. Se conserva el documento completo o la totalidad del contenido relevante, y el registro del procedimiento de búsqueda y de los elementos examinados.
- **R9 (no guardar el texto de la política).** Queda modificado por esta sección en lo relativo al fragmento literal que sustenta un hallazgo. **Decidido por el abogado, sustituye a la decisión previa.** El resto de R9 no lo modifica este dictamen.

**Pendiente:**

- Integración de la política como entrada de Luna (sección 6, regla actual). El dictamen no la decide.

**Decidido por el desarrollador (modales 2026-12-21):** privacidad de evidencias (acceso solo interno, borrado por solicitud salvo reclamación abierta, enmascarado de correos y teléfonos al guardar) y cambio de LV5 a 30 días por defecto con régimen de hallazgo publicado (spec de Luna, sección 8).

### 13.7 Relación con otras secciones

- Estado «no aplica» y puntuación: spec de consentimiento, sección 12.
- Regla de ausencia de aviso y evidencias: spec de ausencia de aviso, sección 9.

## 14. Notas de implementación CP5 (textos)

Módulos en `apps/desarrollo-seguro/worker/src/`: `public-audit-v2-cookie-policy-copy-types.ts` (tipos de texto y de situación), `public-audit-v2-cookie-policy-copy-texts.ts` (literales), `public-audit-v2-cookie-policy-copy-labels.ts` (etiquetas cerradas de categoría) y `public-audit-v2-cookie-policy-copy.ts` (selección pura `cookiePolicyCopyFor`, que devuelve el texto aprobado o `null`). La prueba `public-audit-v2-cookie-policy-copy.spec.ts` lee los dictámenes #11 y #12 y comprueba cada título y párrafo.

- **Origen.** Textos literales de las secciones 1 a 3 de los dictámenes #11 y #12 (textos del dictamen n.º 13: sección 15 y, para CP5b, sección 16). Los marcadores `[categoría declarada]` y `[categoría]` se sustituyen solo por las etiquetas de R1 (analítica, publicidad, seguimiento, mapa de calor, redes sociales).
- **Sin texto libre.** La selección solo recibe situaciones cerradas (`CookiePolicyCopyRequest`); no hay plantillas ni modelos de lenguaje.
- **Información insuficiente acreditada.** Superado por la sección 16 (CP5b): el marcador se sustituye por la lista de omisiones del vocabulario cerrado.
- **Sin efecto en el informe.** Ningún módulo de puntuación ni de informe consume estos textos todavía.

## 15. Dictamen #13 — decidido por el abogado, sustituye a la decisión previa (dictamen #13, 2026-12-21)

Resoluciones del dictamen n.º 13 que afectan a la política de cookies como evidencia. Dictamen completo y textos literales: [`legal-dictamen-texts-controls-evidence.md`](legal-dictamen-texts-controls-evidence.md), secciones 1, 7 y 10.

### 15.1 Lista cerrada de omisiones

Sustituye al marcador `[información concreta omitida]`. Vocabulario de diez identificadores: `purpose`, `duration`, `publisher_identity`, `third_party_identity`, `third_party_use`, `reject_mechanism`, `withdraw_mechanism`, `manage_mechanism`, `international_transfers`, `automated_decisions`.

- Cada omisión solo se registra si se cumple su condición de acreditación de la tabla 1.a del dictamen.
- Las dos últimas (`international_transfers` y `automated_decisions`) quedan **desactivadas** hasta acreditar sus presupuestos (arts. 13.1.f, 14.1.f, 13.2.f, 14.2.g y 22 RGPD). No se incorporan al hallazgo de la LSSI.
- Hallazgo: «Información insuficiente sobre tecnologías sujetas a consentimiento», con cita del art. 22.2 LSSI, tipificación leve (art. 38.4.g), multa de hasta 30.000 € (art. 39.1.c) y competencia de la AEPD.
- Reglas del motor: no se exige individualizar cada cookie si la información agrupada es suficiente; la cuantía no se multiplica por el número de omisiones; tope 50/100; si no se identifica ninguna omisión concreta, candidato moderado sin penalización.
- No informar cómo rechazar o retirar el consentimiento no equivale a la inexistencia efectiva del mecanismo. Son hechos distintos y requieren evidencias distintas.

### 15.2 Documentos localizados pero no leídos

Estados con penalización 0 y completitud «Incompleta»: `timeout`, `request_limit`, `document_too_large`, `network_error`, `access_restricted` y `unsupported_format`.

- Textos literales aprobados para `timeout`, `request_limit`, `document_too_large`, `network_error` y `access_restricted` (dictamen, apartado 1.b). Ninguno afirma incumplimiento.
- «Acceso restringido por el sitio» solo se usa con evidencia de que la restricción procede del propio sitio o de su infraestructura. Sin esa evidencia, se usa el texto de origen indeterminado (sección 18.1; decidido por el abogado, dictamen #15, sustituye a la decisión previa de usar el texto neutro). Si solo se ha producido un error de comunicación, se usa el texto de error de red.
- **PENDIENTE:** el dictamen fija penalización y completitud para `unsupported_format`, pero no aporta texto propio. No se publica un texto inventado; se consulta al abogado.

### 15.3 Atribución por fila y descargo general

- Encabezado de columna: «Finalidad declarada por el sitio». Fila: «Según la política de cookies del sitio: [finalidad].». Estado: «Finalidad no verificada independientemente.». Fuente: «Documento informativo del sitio web.».
- Si la fuente es una política de privacidad, un CMP u otro documento, se usa su denominación o «Según la información publicada por el sitio».
- Un único descargo visible asociado a la tabla (texto literal en el dictamen, apartado 1.c).
- Queda prohibido mostrar una finalidad declarada y otra acreditada con una apariencia que impida distinguir su naturaleza probatoria.
- Sustituye cualquier formulación previa de finalidades en tablas.

### 15.4 Variante única «sin acción afirmativa de consentimiento»

Decidido por el abogado, sustituye a la decisión previa: se publica solo la variante específica, que es autónoma y conserva las reservas del texto general (texto literal en el dictamen, apartado 1.d).

- Requiere una secuencia temporal acreditada. La presencia de una cookie en la captura final no basta para afirmar que se instaló sin consentimiento.
- Sigue siendo candidato, sin penalización ni cuantía sancionadora.

### 15.5 Discrepancia acreditada: texto del dictamen #12 ratificado

Se ratifica el texto «Discrepancia entre la información declarada y el comportamiento acreditado» (dictamen, apartado 1.e). No se activa por coincidencia de nombre y dominio con el catálogo, salvo que existan evidencias adicionales que acrediten la finalidad efectiva y la contradicción informativa.

### 15.6 Minimización visual de capturas

Decidido por el abogado, sustituye a la decisión previa (conflicto registrado en 15.8).

- Se enmascaran los datos personales innecesarios: correos, teléfonos, nombres de terceros, fotografías identificables, direcciones particulares, DNI/NIE, matrículas que identifiquen personas, datos de formularios, identificadores de clientes o pedidos potencialmente personales, datos de menores (protección reforzada) y categorías especiales (evitar su conservación ordinaria).
- Credenciales, tokens y secretos visibles: eliminar o enmascarar.
- No requieren enmascarado: denominaciones de personas jurídicas, logotipos comerciales, textos de controles de consentimiento y finalidades de cookies.
- Enmascarado opaco e irreversible. No se conservan capas ocultas, metadatos ni elementos recuperables.
- Enmascarado local antes de cualquier envío a Luna (preferente). El envío de capturas con datos personales está sujeto a la spec de Luna, secciones 8 y 14.

### 15.7 Pendientes no decididos

- Base jurídica propia de DesarrolloSeguro para tratar datos personales de terceros que aparezcan en capturas.
- Evaluación contractual del proveedor de IA: condición jurídica, conservación, subencargados y transferencias.
- Evaluación de impacto (art. 35 RGPD), cuando proceda.
- Verificación de la fuente documental específica de la cookie `ttp` (ver la spec del catálogo y `doc/public-audit-v2-tracker-catalog.md`).

### 15.8 Conflicto con decisiones previas del desarrollador (norma 32)

- **Enmascarado de capturas.** Decidido por el abogado, sustituye a la decisión previa: el enmascarado no se limita a correos y teléfonos (sección 13.6 de esta spec). Esto cambia la decisión de activar Luna y revisar la privacidad después. Las funcionalidades que dependan de datos personales o del proveedor de IA quedan **desactivadas** hasta cumplir la sección 10 del dictamen. La lista está en la spec de Luna, sección 14.

### 15.9 Tareas de implementación derivadas

Cada tarea es pequeña y revisable por separado (norma 17). Ninguna se inicia sin especificación aprobada en la spec indicada.

| Tarea | Alcance | Spec afectada | Condición previa |
|---|---|---|---|
| A. Textos CP5 | Diez omisiones con dos desactivadas; textos de documento no leído (5 textos y estados); atribución por fila; descargo general; variante «sin acción afirmativa»; texto ratificado del #12 | Esta spec (secciones 14 y 15) | Ninguna |
| B. Vocabulario de controles (NA2a) | Clasificaciones accept, configure, ambiguous, informational y dismiss; `save_preferences`; no pulsar controles ambiguos; Luna decide por contexto o devuelve `indeterminate`; el enlace a la política no cuenta como configure; «Ajustes» ajeno a cookies no cuenta; mecanismo visible = mecanismo presente | Spec de controles de consentimiento | Ninguna |
| C. Catálogo Pinterest y TikTok | `_pin_unauth` y `_pinterest_ct_ua` (publicidad, 1 año de referencia, duración observada separada); `_ttp` aprobada; `ttp` pendiente de fuente; campos `referenceProvider`, `verifiedProvider`, `referencePurpose`, `verifiedPurpose`, `referenceDuration`, `observedDuration`, `sourceUrl`, `sourceVerifiedAt` | Spec del catálogo y `doc/public-audit-v2-tracker-catalog.md` | La entrada `ttp` no se activa hasta verificar su fuente |
| D. LV5: retención y evidencias | `legal_hold` con revisión cada seis meses y sin levantamiento automático; cómputo de fecha a fecha con último día del mes y zona horaria documentada; `originalHash` y `redactedHash`; original no conservado de forma permanente; textos de enmascarado | Spec de Luna, sección 8 | Ninguna |
| E. Regla de ausencia de aviso | Activación por clasificación acreditada no exenta (mapas de calor, grabación de sesiones, redes sociales con cookie de seguimiento en carga limpia; botón pasivo no); mecanismo visible de selección y confirmación; variante con secuencia temporal acreditada | Spec de ausencia de aviso | B (criterio de mecanismo) y D (evidencias) |
| F. Textos de nota provisional | Texto breve y ampliado; sin sello; estado «Verificación pendiente» para sellos activos; topes de incumplimientos acreditados | Spec de dimensiones de puntuación | Condiciones de suspensión y reactivación de sellos (pendiente) |
| G. Minimización de capturas antes de Luna | Enmascarado local previo al envío; opaco e irreversible; sin metadatos; desactivación de funcionalidades con datos personales o proveedor de IA hasta cumplir la sección 10 del dictamen | Spec de Luna, secciones 8 y 14; esta spec, sección 13.6 | Base jurídica propia y evaluación contractual del proveedor (pendientes) |

## 16. Notas de implementación CP5b (dictamen n.º 13, textos)

Fuente: dictamen n.º 13, apartados 1.a a 1.e (respuesta a la consulta 9, 2026-12-21). Su archivo `agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md` ya está en el repositorio; `public-audit-v2-cookie-policy-copy.spec.ts` comprueba además que cada literal aparece en él.

Módulos en `apps/desarrollo-seguro/worker/src/`: `public-audit-v2-cookie-policy-copy-texts.ts` (literales), `public-audit-v2-cookie-policy-copy-omissions.ts` (vocabulario cerrado de omisiones y texto «Información insuficiente…»), `public-audit-v2-cookie-policy-copy-table.ts` (atribución por fila, encabezado y descargo de tabla) y `public-audit-v2-cookie-policy-copy.ts` (selección pura `cookiePolicyCopyFor`). Sin conexión al informe ni a la puntuación.

- **1.a Omisiones.** Vocabulario cerrado de diez identificadores con su texto literal. `international_transfers` y `automated_decisions` están desactivadas: `insufficientInformationCopy` lanza `RangeError` si reciben alguna. Se listan solo las omisiones acreditadas, un párrafo por omisión, en orden de vocabulario y sin duplicados. Lista vacía: sin texto. No se multiplica la cuantía por el número de omisiones.
- **1.b Política no leída.** Cinco textos (`timeout`, `request_limit`, `document_too_large`, `network_error`, `access_restricted`, neutro). `unsupported_format` reutiliza el texto de documento no procesable del dictamen n.º 12. Todos son informativos, sin penalización. «Acceso restringido por el sitio» no tiene texto aprobado: con `attributableToSite` verdadero, `cookiePolicyCopyFor` devuelve `null` hasta que el dictamen apruebe una redacción.
- **1.c Tabla.** Encabezado «Finalidad declarada por el sitio», atribución por fila («Según la política de cookies del sitio: [finalidad].» o «Según la información publicada por el sitio: [finalidad].»), estado «Finalidad no verificada independientemente.», fuente «Documento informativo del sitio web.» y un único descargo. La denominación de la política de privacidad o del CMP no está aprobada: se usa la expresión genérica.
- **1.d Sin acción afirmativa.** La variante completa del dictamen sustituye a la variante del n.º 12. Exige `temporalSequenceProven`: si no está acreditada, devuelve el texto general del n.º 12.
- **1.e Discrepancia.** Título «Discrepancia entre la información declarada y el comportamiento acreditado» con los párrafos del n.º 12. Exige `additionalEvidenceProven`; la coincidencia de nombre y dominio no la activa y devuelve `null`.

Decidido por el abogado, sustituye a la decisión previa (dictamen n.º 13, 2026-12-21):
- Se retira el texto «Discrepancia entre la información declarada y el comportamiento observado» del n.º 11 y la petición `documented_discrepancy`: la coincidencia por nombre y dominio no tiene texto publicable en CP5.
- Se retira la variante «sin acción afirmativa» del n.º 12 (1.b), sustituida por la del n.º 13 (1.d).
- Se retira el marcador `[información concreta omitida]`: sustituido por el vocabulario cerrado de omisiones (1.a).

Pendiente: resolver el texto de atribución a un sitio para «acceso restringido».

## 17. Dictamen #14 — decidido por el abogado, sustituye a la decisión previa (dictamen #14, 2026-12-21)

Resoluciones del dictamen n.º 14 que afectan a la política de cookies como evidencia. Dictamen completo y textos literales: [`legal-dictamen-14-texts-catalog-luna.md`](legal-dictamen-14-texts-catalog-luna.md), secciones 1, 2, 4 y 5. Consulta de origen: [`legal-consulta-10-texts-catalog-luna.md`](legal-consulta-10-texts-catalog-luna.md). Por la norma 32, el dictamen prevalece sobre las decisiones previas que entren en conflicto; cada conflicto se marca con la expresión «decidido por el abogado, sustituye a la decisión previa». Esta sección no implementa nada: los textos y reglas quedan pendientes de la tarea derivada indicada en 17.8.

Resumen por apartado del dictamen:

| Apartado | Decisión | Sección de esta spec |
|---|---|---|
| 1.a | Texto específico para `unsupported_format` | 17.1 |
| 1.b | Dos textos según atribución de la restricción | 17.1 |
| 1.c | Fórmulas de atribución con dos puntos | 17.2 |
| 1.d | Viñetas preferentes para las omisiones | 17.3 |
| 2 | Diferencia por catálogo recuperada como hallazgo informativo | 17.4 |
| 4 | Etiquetas entre corchetes y enmascarado de nueve cifras | 17.5 |
| 5 | Catálogo: `_epik`, `_derived_epik`, `_pin_aem`; `ttp` pendiente; `_pinterest_ct_ua` solo en `ct.pinterest.com` | 17.6 |
| 3 y 6 | Controles de consentimiento y Luna | Consent «no aplica», sección 14; Luna, sección 15 |

### 17.1 Documentos localizados pero no leídos (dictamen §1.a y §1.b)

**Documento en formato no procesable (`unsupported_format`).** Decidido por el abogado, sustituye a la decisión previa: se aprueba un texto propio, que identifica la limitación como propia del procedimiento de auditoría y no del titular. Resuelve el pendiente de la sección 15.2. Penalización 0; severidad informativa; cuantía no procede; completitud incompleta. Se usa también para PDF escaneados cuyo contenido no pueda extraerse con las herramientas disponibles.

> Se ha localizado un documento potencialmente relacionado con la información sobre cookies del sitio web. Aunque ha sido posible acceder a él, su formato no ha permitido completar la lectura mediante el procedimiento automatizado de auditoría.
>
> La comprobación de las obligaciones informativas ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

**Acceso restringido por el sitio.** Decidido por el abogado, sustituye a la decisión previa: el texto neutro de `access_restricted` aprobado en el dictamen n.º 13 (1.b) se sustituye por dos textos diferenciados, según se pueda atribuir la restricción al sitio o a su infraestructura. Sin atribución, se usa el de origen indeterminado. Penalización 0; completitud incompleta.

Evidencia necesaria para usar la atribución específica:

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

Para usar la atribución específica se conservan, como mínimo: URL solicitada, fecha y hora, código de respuesta, cabeceras relevantes, contenido de la respuesta cuando exista y resultado de una comprobación adicional. No se afirma que el titular haya bloqueado deliberadamente la auditoría. La restricción no autoriza a eludir controles de acceso, autenticación o protección del sitio.

Texto, restricción atribuible:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web.
>
> Las respuestas obtenidas durante la auditoría permiten atribuir la restricción de acceso al sitio web o a su infraestructura de prestación del servicio.
>
> No ha sido posible examinar el contenido del documento ni determinar si dicha restricción afecta a otros usuarios. Este resultado no acredita por sí mismo un incumplimiento normativo.

Texto, origen de la restricción indeterminado:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría no ha sido posible acceder a su contenido debido a una restricción cuyo origen no se ha podido determinar.
>
> La comprobación ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

Efecto de ambos: cero puntos. Resuelve el pendiente de la sección 16 («texto de atribución a un sitio para acceso restringido»).

### 17.2 Atribución genérica de la finalidad declarada (dictamen §1.c)

Decidido por el abogado, sustituye a la decisión previa: se aprueban las fórmulas con dos puntos y se amplía la atribución cuando la fuente está identificada. Sustituye la nota de la sección 16 (1.c) que dejaba sin aprobar la denominación de la política de privacidad o del CMP.

- Genérica, aprobada literalmente: «Según la información publicada por el sitio: [finalidad].» y «Según la política de cookies del sitio: [finalidad].»
- Con fuente identificada: «Según la política de privacidad del sitio: [finalidad].» y «Según el gestor de consentimiento del sitio: [finalidad].»
- La finalidad incorporada debe corresponder a una declaración efectivamente localizada. Si se usa una categoría normalizada del motor, no se presenta como cita textual del titular.
- Se mantiene el descargo general de la tabla aprobado en el dictamen n.º 13 (1.c; sección 15.3).

### 17.3 Formato de la lista de omisiones (dictamen §1.d)

Decidido por el abogado, sustituye a la decisión previa: la lista de omisiones se presenta en viñetas, ya no en un párrafo por omisión (sección 16, 1.a). Se admiten párrafos independientes, pero se recomiendan viñetas para identificar cada omisión.

> Tras examinar los mecanismos de información accesibles durante la sesión analizada, se han acreditado las siguientes omisiones informativas:
>
> * [omisión acreditada, un elemento por identificador del vocabulario de 15.1]
>
> Estas deficiencias resultan incompatibles con el deber de información clara y completa establecido en el artículo 22.2 de la LSSI.

Las viñetas (finalidad, periodo de conservación, retirada del consentimiento y demás identificadores) son ilustrativas: el motor incorpora solo las omisiones acreditadas en cada auditoría, con el texto de cada identificador del dictamen n.º 13 (1.a). Se mantiene un único fundamento sancionador y un único tope. Lista vacía: sin texto, como en 16.

### 17.4 Diferencia entre la finalidad declarada y la clasificación de referencia (dictamen §2)

Decidido por el abogado, sustituye a la decisión previa: se recupera el hallazgo documental basado solo en el catálogo como hallazgo informativo, con una denominación que no lo confunde con una contradicción acreditada. Sustituye la retirada del texto «Discrepancia entre la información declarada y el comportamiento observado» y de la petición `documented_discrepancy` de la sección 16 (1.e y n.º 11), y la denominación «Discrepancia documental» usada en la sección 13.2. El dictamen n.º 13 pretendía impedir su elevación automática a incumplimiento, no suprimir su publicación.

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

- Coincidencia débil, nombre genérico o posibilidad razonable de confusión entre tecnologías: la diferencia se registra solo a nivel interno.
- Coincidencia solo por nombre, sin dominio: el dictamen no la admite como evidencia de asociación; se mantiene la regla del dictamen n.º 12 (indicio insuficiente).
- Si además se acredita la finalidad no exenta y el comportamiento efectivo, rige la «Discrepancia acreditada» de la sección 13.2 (tope 50), sin cambio.

### 17.5 Enmascarado de datos (dictamen §4)

Decidido por el abogado, sustituye a la decisión previa: las etiquetas de enmascarado se escriben entre corchetes. Sustituye las etiquetas sin corchetes de la sección 14.4 de la spec de Luna (`CORREO ENMASCARADO`, `TELÉFONO ENMASCARADO`).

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

Los corchetes distinguen las sustituciones de DesarrolloSeguro del contenido original. El fragmento se presenta como extracto con enmascarado identificado, no como reproducción literal íntegra.

**Números de nueve cifras.** Nueva regla aprobada por el abogado, con condiciones:

| Circunstancia | Tratamiento |
|---|---|
| Nueve cifras con contexto telefónico inequívoco | [TELÉFONO ENMASCARADO] |
| Nueve cifras sin contexto suficiente | [DATO NUMÉRICO ENMASCARADO] |
| Número técnico inequívoco y necesario para la evidencia | Conservar |
| Número técnico no necesario | Puede enmascararse |
| Enmascarado que altera el significado probatorio | Invalidar la evidencia o revisar excepcionalmente el original |

- Contexto telefónico: «tel.», «teléfono», «móvil», «llamar», «phone», «telephone» o «mobile», efectivamente vinculados al número.
- La regla es una medida parcial. No cubre todos los formatos internacionales, prefijos, separadores ni extensiones. No se exige detección infalible, sí un procedimiento proporcionado y evaluado periódicamente. Fundamento: arts. 5.1.c, 25 y 32 RGPD.
- Las excepciones de la sección 14.4 de Luna (referencias normativas, duraciones, identificadores técnicos de cookies y valores imprescindibles) se mantienen.

### 17.6 Catálogo de tecnologías (dictamen §5)

Detalle en la spec del catálogo, sección 7. Resumen:

- `_epik`, `_derived_epik` y `_pin_aem`: incorporación favorable, categoría publicidad, sin perjuicio de acreditar su uso efectivo.
- `_pinterest_ct_ua`: reconocimiento limitado a `ct.pinterest.com`. Sin evidencia técnica de ese dominio se trata como hipótesis de reconocimiento, no como atribución verificada.
- `ttp` de TikTok: decidido por el abogado, sustituye a la decisión previa. La entrada `ttp` de la ampliación social del 2026-12-21 no cuenta como cookie reconocida hasta conservar el fragmento de la política oficial de TikTok que cumple los requisitos de su apartado 5.a. No se extrapola desde `_ttp`.

### 17.7 Luna

Activación en la modalidad de regiones minimizadas, lista de diez condiciones, base jurídica, contrato del proveedor, EIPD, enmascarado local y conservación con `legal_hold`: spec de Luna, sección 15.

### 17.8 Tareas derivadas

Cada tarea es pequeña y se revisa por separado (norma 17). Ninguna empieza sin aprobación de su spec (norma 6). Cuando una tarea cambie textos o tests, actualiza los tests y fixtures que expresen el contrato anterior en la misma tarea (norma 31): en particular, `public-audit-v2-cookie-policy-copy.spec.ts` lee el dictamen n.º 13 y los textos de 15.2 y 16.

| Tarea | Alcance | Spec afectada | Condición previa |
|---|---|---|---|
| CP5c. Textos del dictamen n.º 14 | Textos de 17.1 (`unsupported_format`, dos textos de restricción), atribución de 17.2, viñetas de 17.3 y diferencia de 17.4; retirar el texto neutro de `access_restricted` | Esta spec (secciones 16 y 17) | Ninguna |
| NA2c. Vocabulario de controles | Sinónimos de 14.2 de la spec de consentimiento; contexto obligatorio también para rechazo (14.1 de esa spec) | Spec de «no aplica», sección 14 | Ninguna |
| LV5c. Enmascarado y `legal_hold` | Etiquetas entre corchetes, regla de nueve cifras, levantamiento y revisión semestral de `legal_hold` con registro mínimo | Spec de Luna, secciones 14.4 y 15.7; esta spec, 17.5 | Ninguna para etiquetas; levantamiento sujeto a la política interna |
| Catálogo | `_epik`, `_derived_epik`, `_pin_aem`; `_pinterest_ct_ua` solo en `ct.pinterest.com`; `ttp` pendiente | Spec del catálogo, sección 7 | Fuente oficial con `sourceUrl` y `reviewedAt` para cada entrada; fragmento de `ttp` |
| Sellos | Suspensión de siete días, retirada por imposibilidad o por incumplimiento, textos y reactivación | Spec de dimensiones de puntuación, sección 14 | Actualización de las condiciones públicas de concesión y mantenimiento |
| Regiones minimizadas de Luna | Recorte local, enmascarado previo, orden de comprobación y tabla de tipos de captura | Spec de Luna, sección 15.1 | Las diez condiciones de la sección 15.2 de Luna |
| Plantilla de evaluación de interés legítimo | Documento interno con los campos de 15.3 de Luna | Spec de Luna, sección 15.3 | Ninguna (documento, sin código) |
| Plantilla de evaluación de impacto (EIPD) | Evaluación previa de riesgos con la decisión motivada sobre la necesidad de EIPD (15.5 de Luna) | Spec de Luna, sección 15.5 | Volumen previsto de auditorías y flujos de capturas |

**Pendientes que no decide este dictamen:** acuerdo contractual del proveedor de Luna; retención, entrenamiento, subencargados y ubicación del tratamiento; volumen de auditorías; comprobación literal de la fuente de `ttp`; evidencia del dominio de `_pinterest_ct_ua`.

### 17.9 Notas de implementación CP5c

Implementado en `apps/desarrollo-seguro/worker/src/public-audit-v2-cookie-policy-copy*.ts`, con pruebas de igualdad literal frente a `legal-dictamen-14-texts-catalog-luna.md`:

- **17.1:** `COOKIE_POLICY_COPY_TEXTS.unsupportedFormat` sustituye a `policyNotProcessable`. `ACCESS_RESTRICTED_COPY_TEXTS` sustituye el texto neutro de `access_restricted`: `attributableToSite` elige el texto atribuible o el de origen indeterminado, y ya no devuelve `null`.
- **17.2:** las atribuciones de la tabla llevan dos puntos y añaden las fuentes de privacidad y CMP (`cookie_policy`, `privacy_policy`, `consent_manager`, `other_document`).
- **17.3:** las omisiones se componen como bloque de viñetas (`CookiePolicyCopyBlock`), no como párrafos. El cierre usa el literal del dictamen n.º 14 («…artículo 22.2 de la LSSI.»). Las dos frases de sanción del dictamen n.º 13 se mantienen, porque el dictamen n.º 14 no las retira expresamente.
- **17.4:** `catalogDifferenceCopy` (`public-audit-v2-cookie-policy-copy-catalog-difference.ts`) devuelve `publishable`, `internal_only` o `not_admitted`. Siempre 0 puntos, sin tope y sin cuantía. Coincidencia solo por nombre: `not_admitted`. Coincidencia débil o genérica, fuente no verificable o finalidad declarada no inequívoca: `internal_only`. Solo `publishable` produce texto, con la categoría de referencia sustituida por su etiqueta cerrada.

## 18. Dictamen #15 (dictamen n.º 15, 2026-12-22)

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartado A.2.a.

### 18.1 Acceso restringido de origen indeterminado (decidido por el abogado, sustituye a la decisión previa)

El texto neutro de `access_restricted` del dictamen n.º 13 (1.b) queda **sustituido**. Reglas:

| Situación | Texto |
|---|---|
| Restricción atribuible al sitio o a su infraestructura (sección 13.4, tabla de evidencia) | Texto de restricción atribuible (sección 17.1, sin cambios) |
| Evidencia de restricción sin posibilidad de atribuirla | Texto de origen indeterminado (abajo) |
| Solo error de comunicación, sin evidencia de restricción | Texto de error de red |

Texto de origen indeterminado, definitivo:

> Se ha localizado una referencia a un documento potencialmente relacionado con la información sobre cookies del sitio web. Durante la auditoría no ha sido posible acceder a su contenido debido a una restricción cuyo origen no se ha podido determinar.
>
> La comprobación ha quedado incompleta. Este resultado no acredita por sí mismo un incumplimiento normativo.

Severidad informativa; 0 puntos; completitud incompleta; cuantía sancionadora no procede.

### 18.2 Criterios de aceptación

- Con evidencia de restricción sin atribución, se muestra exactamente el texto de 18.1.
- Sin evidencia de restricción, nunca se muestra el texto de origen indeterminado; se muestra el de error de red.
- Ninguna de las tres ramas penaliza ni declara incumplimiento.
