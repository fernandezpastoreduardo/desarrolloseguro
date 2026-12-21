# Política de cookies del sitio como evidencia (V2)

Estado: especificación (no implementada). Fecha: 2026-12-21. Decisiones del desarrollador del 2026-12-21 recogidas en las secciones 3 y 4 (incluidas las de la entrevista Q6-Q11). Puntos sin decidir, en la sección 8.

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

1. **Uso solo como evidencia a favor.** Una cookie que la política declara como analítica, publicidad, seguimiento, mapa de calor o redes sociales, y que se instala en la primera carga limpia, cuenta como no exenta aunque el catálogo no la conozca. Declararla «técnica» no la exime. Las cookies no declaradas siguen sin reconocerse. No hay hallazgo de transparencia por cookies no declaradas.
2. **Localización.** Solo se sigue (a) enlaces de la propia página, del aviso o del pie cuyo texto o ruta indiquen «cookies», y (b) la declaración del CMP reconocido en su URL oficial. El dominio debe ser el mismo del sitio o el del CMP oficial. Se lee una página adicional, con límites de tiempo y tamaño (sección 4, R7). No se usan rutas habituales.
3. **Formatos admitidos.** Tablas HTML, declaraciones de CMP reconocidos, listas y texto libre.
4. **Regla de declaración en listas y texto libre.** Cuenta como declarada una cookie cuyo nombre exacto aparece bajo un encabezado de categoría. El encabezado debe corresponder a **una sola** categoría. Si un encabezado agrupa varias categorías, las cookies bajo él no cuentan.
5. **Política no encontrada o no interpretable.** Nada cambia: el catálogo es la única fuente. El informe indica, sin sanción asociada, «política de cookies no leída», con un motivo cerrado: no encontrada, inaccesible, no interpretable, demasiado grande o límite de lectura superado.
6. **Prevalencia del catálogo (decidido por el desarrollador, 2026-12-21; sustituye a la propuesta del agente principal).** Si el catálogo reconoce una cookie como técnica o funcional y la política del sitio la declara de seguimiento, cuenta la clasificación del catálogo: la cookie es técnica y no cuenta. La política solo añade evidencia para cookies que el catálogo **no** reconoce. La discrepancia se registra como dato informativo, sin efecto en la puntuación.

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

  Los grupos de sinónimos se escriben aquí y no se amplían sin decisión del desarrollador. Cualquier otra declaración (p. ej. técnica, funcional, necesaria) se ignora y no produce no exención. Una declaración que no coincida con ningún grupo se ignora.
- **R2. Coincidencia exacta.** El nombre debe coincidir exactamente con el nombre observado (distingue mayúsculas). No hay coincidencia por prefijo ni por parecido.
- **R3. Encabezado de una sola categoría.** Bajo un encabezado que agrupa varias categorías, ninguna cookie cuenta como declarada.
- **R4. Tablas HTML.** Una tabla cuenta si tiene una columna de nombre y una columna de categoría. Una celda de categoría con varias categorías no cuenta.
- **R5. Declaración de CMP reconocido.** Se lee solo desde la URL oficial del CMP reconocido por el catálogo de CMP. El dominio debe coincidir con el oficial documentado. La lista de CMP reconocidos es la cerrada de la sección 8, punto 1 (Cookiebot e Iubenda, decisión del desarrollador del 2026-12-21).
- **R6. Enlaces candidatos.** Un enlace es candidato si su texto contiene «cookies» o su ruta lo contiene, y está en la propia página, en su aviso o en su pie. Un enlace a otro dominio que no sea el CMP oficial no es candidato. Se aplica la prioridad de Q9 (sección 3.1).
- **R7. Una página adicional, con límites.** Se lee como mucho una página, con los límites de Q7: 10 s, 1 MiB y 3 peticiones (contando redirecciones), sin formularios ni sesión. Correspondencia entre límite excedido y motivo (decisión del desarrollador, 2026-12-21): exceso de tamaño, `too_large` («demasiado grande»); exceso de tiempo o de peticiones, `read_limit_exceeded` («La lectura superó el tiempo o el número de peticiones permitidos»). Un fallo de transporte, una redirección no admitida o un navegador que no renderiza siguen siendo `inaccessible`.
- **R8. Método de lectura.** HTTP directo primero. Se usa el navegador solo si la lectura HTTP no produce tablas ni texto utilizable (Q6). La lectura no interactúa con la página: no hace clic, no envía formularios, no acepta ni rechaza, y no altera el perfil limpio.
- **R9. Privacidad.** No se guarda el texto de la política. Se guardan solo: nombres de cookies declaradas, categoría cerrada de cada declaración y hash SHA-256 del texto normalizado (sin etiquetas ni espacios sobrantes, Q11). No se publican URLs completas ni citas. Se cumple E7.
- **R10. Sin efecto sobre la detección de aviso.** La política no altera el detector negativo de aviso (E3), el reconocimiento visual de Luna ni las condiciones E1 a E8. Una política que describe un sistema de consentimiento no prueba ni niega que exista un aviso visible.
- **R11. Cookie observada.** Una cookie declarada cuenta solo si se observa instalada en la fase `before_consent`, checkpoint `initial`, de la primera carga limpia. La declaración identifica la categoría; no sustituye la observación de la instalación.
- **R12. Texto publicado.** La evidencia de política no genera texto nuevo para el informe. Cualquier texto se decide aparte (sección 8, punto 2). Una cookie que el catálogo no reconoce y que la política declara de seguimiento puede citarse como «según la política del sitio»; esa expresión no aplica a cookies que el catálogo reconoce (decisión 6).
- **R13. Regla A (fuera de esta spec).** La evidencia de política no alimenta la regla A. Queda registrado en `wanna-bes.md` como idea aplazada, pendiente de medición previa.

## 5. Criterios de aceptación

1. Una cookie observada antes de elegir, no reconocida por el catálogo y declarada en una de las categorías de R1 bajo un encabezado de una sola categoría, cuenta como no exenta.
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
12. La lectura no hace clic, no envía formularios ni acepta o rechaza nada (R8).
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
- **CP4. Cruce con cookies observadas.** Aplica R10, R11 y la decisión 6 sobre las cookies no reconocidas por el catálogo. Pruebas de los criterios 1 a 6, 15 y 16. Depende de CP3. T3 (PR #289) ya está fusionado en main.
- **CP5. Presentación y texto.** Línea «según la política del sitio» para los casos de CP4 no reconocidos por el catálogo (R12), si el abogado lo aprueba, y presentación de «política de cookies no leída». Depende de CP4 y de la sección 8, punto 2.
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

## 11. Dictamen #12 — decidido por el abogado, sustituye a la decisión previa

Fuente: [`legal-dictamen-cookies-unrecognized-and-evidence.md`](legal-dictamen-cookies-unrecognized-and-evidence.md), respuesta a la [consulta 8](legal-consulta-8-cookies-unrecognized.md) (2026-12-21). Por la norma 32, el dictamen prevalece sobre las decisiones previas del desarrollador que entren en conflicto. Cada punto indica su sección del dictamen.

### 11.1 Cookie no reconocida por el catálogo, pero declarada en la política (P-C, dictamen §1.a y §1.b)

- **Declarada como técnica o necesaria.** La finalidad queda `indeterminate`. Penalización 0 puntos. Impide «no aplica». No es hallazgo sancionable. Una cookie no queda exenta por llamarse técnica, necesaria, esencial o estrictamente necesaria. Texto publicable:

  > El titular del sitio web declara que esta tecnología tiene una finalidad técnica o necesaria. Durante la auditoría no se ha podido verificar de manera independiente su finalidad efectiva ni determinar si concurren las condiciones de exención previstas en el artículo 22.2 de la LSSI.

- **Declarada como analítica, publicitaria o de seguimiento.** Es un indicio cualificado, no una clasificación automática. Penalización 0 puntos. Impide «no aplica». Candidato a incumplimiento si se instala sin consentimiento. No lleva cuantía publicable. Se reproduce la finalidad concreta declarada, sin la expresión «declarada como no exenta por el sitio», salvo que el propio titular diga que la tecnología está sujeta a consentimiento. Texto publicable:

  > Según la información publicada por el titular del sitio web, esta tecnología tiene una finalidad de [categoría declarada]. Su presencia ha sido detectada durante la sesión analizada, si bien no se ha podido verificar de manera independiente su finalidad efectiva ni determinar de forma concluyente su régimen de consentimiento.

  Si la instalación se detecta antes de cualquier elección o tras rechazar, el texto añade:

  > La tecnología ha sido detectada sin que durante la sesión analizada se haya registrado una acción afirmativa de consentimiento. La finalidad declarada por el titular constituye un indicio relevante para su evaluación conforme al artículo 22.2 de la LSSI, sin que este resultado permita acreditar por sí solo un incumplimiento.

### 11.2 Descriptor «tracking» y discrepancias (dictamen §1.c y §1.d)

- **`tracking` es un descriptor transversal, no una categoría del catálogo.** No se asigna una finalidad específica por el término. Si la política usa solo «seguimiento», se conserva esa declaración y se trata como indicio de la sección 11.1. Dictamen §1.d.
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

### 11.3 Tercero y cookies propias (dictamen §3)

- **Tercero.** Criterio técnico: dominio registrable (eTLD+1, con lista de sufijos públicos actualizada). No determina la identidad jurídica de responsables, encargados ni destinatarios. Datos cedidos a una tercera empresa o tratamiento por un tercero independiente exigen evidencia adicional. Descargo obligatorio:

  > La clasificación por dominio se realiza atendiendo al ámbito técnico de las tecnologías identificadas. Esta clasificación no determina por sí misma la identidad jurídica de las entidades que intervienen en el tratamiento, su relación empresarial ni su condición de responsable, encargado o tercero.

- **Cookie propia desconocida y no declarada.** Estado `indeterminate`, 0 puntos, impide «no aplica». Detalle en la spec de consentimiento, sección 11.1 (U2).

### 11.4 Estados de acceso a la política (dictamen §2.c)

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

**Candidato moderado «Información sobre cookies no localizada» (dictamen §2.a).** Severidad interna moderada (relevancia, no certeza). Penalización 0 puntos. Sin tope. Sin cuantía. Se publica como candidato. La completitud de la comprobación es no concluyente. Si se quiere reflejar cuantitativamente, usar el indicador de cobertura o completitud de la spec de consentimiento, sección 11.2. Consistente con la decisión 5 (sin sanción asociada).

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

### 11.5 Luna (dictamen §8)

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

### 11.6 Conservación de evidencias y redacción del fragmento (dictamen §6)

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

**PENDIENTE (no decidido por el agente):**

- Privacidad y RGPD de conservar evidencias con datos personales, y su política de acceso y eliminación. El dictamen pide limitar los datos a lo estrictamente necesario, restringir el acceso y prever eliminación y conservación excepcional ante reclamaciones (arts. 5.1.c, 5.1.e, 5.2, 6.1.f, 17.3.e y 32 RGPD).
- Cambio en la especificación de Luna (LV5) y su retención de 30 días. No se modifica hasta que el desarrollador decida.
- Integración de la política como entrada de Luna (sección 6, regla actual). El dictamen no la decide.
- Fórmula de cobertura y de completitud (spec de consentimiento, sección 11.2).

### 11.7 Relación con otras secciones

- Estado «no aplica» y puntuación: spec de consentimiento, sección 11.
- Regla de ausencia de aviso y evidencias: spec de ausencia de aviso, sección 11.
