# Política de cookies del sitio como evidencia (V2)

Estado: especificación (no implementada). Fecha: 2026-12-21. Decisiones del desarrollador del 2026-12-21 recogidas en la sección 3. Puntos sin decidir, en la sección 8.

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
- rutas habituales de política de cookies adivinadas (`/cookies`, `/politica-de-cookies` y similares);
- seguir enlaces que no sean del propio sitio o del CMP oficial;
- analizar más de una página adicional;
- interpretar lenguaje natural más allá de los formatos y reglas de la sección 4;
- detectar avisos, banners o CMP (eso lo hace el detector de la spec de ausencia de aviso);
- publicar texto de la política, citas o fragmentos;
- cualquier cambio en `/app/`, en la auditoría privada o en otros servicios.

## 3. Decisiones cerradas del desarrollador (2026-12-21)

1. **Uso solo como evidencia a favor.** Una cookie que la política declara como analítica, publicidad, seguimiento, mapa de calor o redes sociales, y que se instala en la primera carga limpia, cuenta como no exenta aunque el catálogo no la conozca. Declararla «técnica» no la exime. Las cookies no declaradas siguen sin reconocerse. No hay hallazgo de transparencia por cookies no declaradas.
2. **Localización.** Solo se sigue (a) enlaces de la propia página, del aviso o del pie cuyo texto o ruta indiquen «cookies», y (b) la declaración del CMP reconocido en su URL oficial. El dominio debe ser el mismo del sitio o el del CMP oficial. Se lee una página adicional, con límites de tiempo y tamaño. No se usan rutas habituales.
3. **Formatos admitidos.** Tablas HTML, declaraciones de CMP reconocidos, listas y texto libre.
4. **Regla de declaración en listas y texto libre.** Cuenta como declarada una cookie cuyo nombre exacto aparece bajo un encabezado de categoría. El encabezado debe corresponder a **una sola** categoría. Si un encabezado agrupa varias categorías, las cookies bajo él no cuentan.
5. **Política no encontrada o no interpretable.** Nada cambia: el catálogo es la única fuente. El informe indica, sin sanción asociada, «política de cookies no leída», con un motivo cerrado: no encontrada, inaccesible, no interpretable o demasiado grande.
6. **Prevalencia del catálogo (decidido por el desarrollador, 2026-12-21; sustituye a la propuesta del agente principal).** Si el catálogo reconoce una cookie como técnica o funcional y la política del sitio la declara de seguimiento, cuenta la clasificación del catálogo: la cookie es técnica y no cuenta. La política solo añade evidencia para cookies que el catálogo **no** reconoce. La discrepancia se registra como dato informativo, sin efecto en la puntuación.

## 4. Reglas

- **R1. Categorías de no exención.** Cuentan como no exentas las declaradas en las categorías cerradas: analítica, publicidad, seguimiento, mapa de calor y redes sociales. Cualquier otra declaración (p. ej. técnica) no produce una no exención. Los sinónimos de estas categorías no se infieren (sección 8).
- **R2. Coincidencia exacta.** El nombre debe coincidir exactamente con el nombre observado (distingue mayúsculas). No hay coincidencia por prefijo ni por parecido.
- **R3. Encabezado de una sola categoría.** Bajo un encabezado que agrupa varias categorías, ninguna cookie cuenta como declarada.
- **R4. Tablas HTML.** Una tabla cuenta si tiene una columna de nombre y una columna de categoría. Una celda de categoría con varias categorías no cuenta.
- **R5. Declaración de CMP reconocido.** Se lee solo desde la URL oficial del CMP reconocido por el catálogo de CMP. El dominio debe coincidir con el oficial documentado.
- **R6. Enlaces.** Un enlace es candidato si su texto contiene «cookies» o su ruta lo contiene, y está en la propia página, en su aviso o en su pie. Un enlace a otro dominio que no sea el CMP oficial no es candidato.
- **R7. Una página adicional.** Se lee como mucho una página adicional, con límites de tiempo y tamaño (valores pendientes, sección 8). Al superar un límite, la lectura es no interpretable o demasiado grande, según el caso.
- **R8. Observación pasiva.** La lectura de la política no interactúa con la página: no hace clic, no envía formularios, no acepta ni rechaza, y no altera el perfil limpio.
- **R9. Privacidad.** No se guarda el texto de la política. Se guardan solo: nombres de cookies declaradas, categoría cerrada de cada declaración, y hash del texto leído. No se publican URLs completas ni citas. Se cumple E7.
- **R10. Sin efecto sobre la detección de aviso.** La política no altera el detector negativo de aviso (E3), el reconocimiento visual de Luna ni las condiciones E1 a E8. Una política que describe un sistema de consentimiento no prueba ni niega que exista un aviso visible.
- **R11. Cookie observada.** Una cookie declarada cuenta solo si se observa instalada en la fase `before_consent`, checkpoint `initial`, de la primera carga limpia. La declaración identifica la categoría; no sustituye la observación de la instalación.
- **R12. Texto publicado.** La evidencia de política no genera texto nuevo para el informe. Cualquier texto se decide aparte (sección 8).

## 5. Criterios de aceptación

1. Una cookie observada antes de elegir, no reconocida por el catálogo y declarada como analítica, publicidad, seguimiento, mapa de calor o redes sociales bajo un encabezado de una sola categoría, cuenta como no exenta.
2. Una cookie declarada solo como técnica o funcional no cuenta como no exenta por la política.
3. Una cookie que el catálogo reconoce como técnica o funcional, declarada de seguimiento por la política, cuenta como técnica y no cuenta. La discrepancia aparece como dato informativo sin efecto en la puntuación.
4. Una cookie no declarada y no reconocida por el catálogo no cuenta y no genera hallazgo de transparencia.
5. Un encabezado que agrupa varias categorías hace que sus cookies no cuenten.
6. Coincidencia exacta: un nombre que solo comparte prefijo o difiere en mayúsculas no cuenta.
7. Cada formato (tabla HTML, CMP reconocido, lista, texto libre) tiene fixtures propios que cubren los casos positivos y negativos de R4 y R5.
8. Solo se siguen enlaces que cumplen R6. Un enlace a un dominio distinto del sitio o del CMP oficial no se sigue.
9. No se prueban rutas habituales. Si no hay enlace candidato, la política no se lee.
10. Se lee como mucho una página adicional. Superar el límite de tiempo o de tamaño produce el motivo cerrado correspondiente.
11. Política no encontrada, inaccesible, no interpretable o demasiado grande: el catálogo es la única fuente, el resto del informe no cambia y el informe muestra «política de cookies no leída» con uno de los cuatro motivos cerrados, sin sanción asociada.
12. La lectura no hace clic, no envía formularios ni acepta o rechaza nada (R8).
13. Lo almacenado contiene solo nombres declarados, categoría cerrada y hash del texto. Una prueba busca en la salida el texto de la política y no lo encuentra (R9).
14. Ninguna salida publica URLs completas ni citas de la política.
15. Con la política leída, el resultado del detector de aviso, de Luna y de las condiciones E1 a E8 es idéntico al que daría sin política (R10).
16. El recorrido completo va de la lectura de la política a la persistencia, la API y la web, con una prueba de integración por cada motivo cerrado y por el caso positivo del criterio 1.
17. Las pruebas y fixtures que expresen el contrato anterior se actualizan en la misma tarea (norma 31).

## 6. Relación con otras specs

- **T3 (clasificador de cookies no exentas, PR #289).** T3 clasifica con el catálogo. Esta spec añade una fuente de categoría solo para cookies que el catálogo no reconoce. T3 no cambia su comportamiento para cookies reconocidas (decisión 6). La integración se hace como tarea posterior a T3, sin alterar su contrato de cookies reconocidas.
- **Regla de ausencia de aviso.** E4 de [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) dice hoy que una cookie no reconocida por el catálogo no cuenta. La decisión 1 introduce una excepción para cookies declaradas. Esa excepción debe reflejarse en E4 cuando se implemente, no antes (sección 8, punto 5). Esta spec no cambia E4 ni la regla de ausencia.
- **Regla A.** Hoy la regla A solo cualifica cookies de proveedores curados (ver [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md)). Si la evidencia de política debe alimentar también la regla A, es un punto pendiente (sección 8).
- **Luna.** La política no entra en las entradas de Luna (entrada sin texto de la página, sin nombres de cookies), según [`public-audit-v2-luna-vision.md`](public-audit-v2-luna-vision.md).

## 7. Troceo en tareas pequeñas

Cada tarea tiene su prueba. Las tareas de implementación no empiezan hasta cerrar los puntos de la sección 8 que las bloquean.

- **CP0. Decisiones y especificación (esta spec).** Cerrada al fusionar este documento.
- **CP1. Lector puro de declaraciones.** Módulo sin red que, dado el contenido de una página, extrae nombres declarados por categoría según R1 a R4. Pruebas con fixtures de tablas, listas, texto libre y encabezados de varias categorías. Bloqueado por los puntos 1 y 3 de la sección 8.
- **CP2. Localizador de la página de cookies.** Selección de enlaces candidatos (R6), límite de una página, límites de tiempo y tamaño, y motivos cerrados de R7 y criterio 11. Pruebas con fixtures. Bloqueado por los puntos 2 y 4 de la sección 8.
- **CP3. Lectura pasiva y registro mínimo.** Integra CP1 y CP2 en la observación pasiva, sin interacción (R8), con almacenamiento de R9. Pruebas con Chromium real. Bloqueado por CP1, CP2 y el punto 6 de la sección 8.
- **CP4. Cruce con cookies observadas.** Aplica R10 y R11 y la decisión 6 sobre las cookies no reconocidas por el catálogo. Pruebas de los criterios 1 a 6 y 15. Depende de CP3 y de T3 (PR #289).
- **CP5. Presentación y texto.** Línea «según la política del sitio» para los casos de CP4, si el abogado lo aprueba, y presentación de «política de cookies no leída». Depende de CP4 y del punto 7 de la sección 8.
- **CP6. Integración y documentación.** Recorrido completo (criterio 16), documentación para humanos en `doc/` y limpieza de `wanna-bes.md`. Depende de CP5.

## 8. Puntos pendientes (sin resolver)

Cada punto se formula al desarrollador o al abogado por separado. No se resuelven por inferencia.

1. **Límites numéricos (desarrollador).** Tiempo máximo, tamaño máximo y número máximo de peticiones para la página adicional. Bloquea CP2.
2. **Método de lectura (desarrollador).** Si la página de cookies se obtiene por petición HTTP directa o renderizada en el navegador de observación. Bloquea CP2 y CP3.
3. **Categorías y sinónimos (desarrollador).** Si términos como «medición», «marketing» o «estadísticas» cuentan como las categorías cerradas de R1. No se infieren. Bloquea CP1.
4. **Selección de enlace (desarrollador).** Orden de prioridad cuando hay varios enlaces candidatos, y si la única página adicional es la primera candidata válida. Bloquea CP2.
5. **Regla de ausencia y regla A (desarrollador).** Si la evidencia de política alimenta solo E4 de la regla de ausencia (que hoy exige catálogo) o también la regla A (que hoy exige proveedor curado). Cambiar E4 requiere actualizar [`public-audit-v2-no-notice-cookies.md`](public-audit-v2-no-notice-cookies.md) en su propia tarea. Bloquea CP4.
6. **Hash (desarrollador).** Algoritmo del hash del texto leído. Por analogía con P14 sería SHA-256; no está confirmado para este caso. Bloquea CP3.
7. **Publicación (abogado).** Si una declaración del propio sitio basta para el encuadre publicable, y si el texto «según la política del sitio» es aceptable. Bloquea CP5.
8. **Fuente del CMP oficial (desarrollador).** Lista de CMP reconocidos con su URL oficial, dependiente del catálogo de CMP de la spec de ausencia de aviso (decisión Q8). Bloquea la parte de R5 en CP2.
9. **Estado de T3 (desarrollador).** PR #289 (clasificador T3, rama `feat/non-exempt-cookies-classifier`) está abierto y sin fusionar a 2026-12-21. Confirmar cuándo se fusiona o si CP4 se apoya en esa rama antes de empezar CP4. Bloquea CP4.

Propuestas no decididas (no son requisitos):

- Nota de T1 en la spec de ausencia de aviso: un iframe inaccesible impide acreditar la ausencia de aviso (`frame_inaccessible`). Propuesta pendiente de confirmación del desarrollador; no es decisión cerrada.
