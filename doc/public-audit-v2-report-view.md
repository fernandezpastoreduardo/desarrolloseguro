# Las vistas de análisis y el informe V2 (`/app/v2/`)

Esta guía explica, para personas, qué ves en `/app/v2/` y cómo leerlo. Hay cuatro vistas, cada una con su propia dirección y su propio título principal:

| Vista | Dirección | Para qué sirve |
| --- | --- | --- |
| Solicitar análisis | `/app/v2/` | Pedir el análisis de un dominio. |
| Progreso | `/app/v2/?audit-job=<id>&audit-host=<dominio>` | Ver en qué paso va un análisis. |
| Informe | `/app/v2/?audit-report=<id>&audit-host=<dominio>` | Leer lo que se comprobó. |
| Historial | `/app/v2/?view=history` (o `?audit-host=<dominio>`) | Consultar los informes que ya existen de un dominio. |

Todas comparten la cabecera y el pie del sitio. Funcionan con teclado y con lector de pantalla, respetan el tema claro u oscuro de tu sistema (o el que elijas en la cabecera) y quitan las animaciones si tienes activado «reducir movimiento». No se guarda nada en tu navegador ni se usan cookies: el estado vive solo en la dirección y en la página abierta, así que puedes guardar o compartir el enlace.

## 1. Solicitar análisis

![Vista «Solicitar análisis»: campo de dominio, botón y tres pasos explicados](img/public-audit-v2/solicitar.jpg)

Escribe solo el dominio (por ejemplo `example.org`, sin `https://`) y pulsa **Solicitar análisis** o Enter. No hace falta cuenta ni confirmar nada más. A la derecha se explica qué pasa: nos dices el dominio, lo observamos desde fuera y te damos el informe. El enlace **Consultar informes anteriores** lleva al historial. Los detalles de operación están en [public-audit-v2-admission.md](public-audit-v2-admission.md).

## 2. Progreso

![Vista de progreso: siete pasos sobre una pantalla oscura y, al lado, lo que se está comprobando ahora](img/public-audit-v2/progreso.jpg)

Muestra los siete pasos del análisis sobre una «pantalla» oscura (también en tema claro) y, al lado, qué se está comprobando ahora. Al terminar un paso, el siguiente se marca «En curso» enseguida, sin esperar a que el servidor confirme su inicio, para que la pantalla no parezca parada; tras el último paso se explica que se está dejando listo el informe. El estado de cada paso va siempre en texto, nunca solo en color:

| Estado | Qué significa |
| --- | --- |
| Superado | El paso terminó; su resultado se verá en el informe. |
| En curso | Se está haciendo ahora. |
| Incompleto | Se comprobó una parte; el informe lo indicará. |
| No disponible | La web no lo permitió; el informe lo marcará como no comprobado. |
| No se completó | El paso se interrumpió. |
| Pendiente | Todavía no ha empezado. |
| Sin información | El análisis falló y el servicio no dice en qué paso se detuvo. |

No hay porcentajes ni tiempos estimados: solo se indica la hora de inicio y el tiempo transcurrido. La página se actualiza sola.

**La etapa en curso se mantiene a la vista.** Cuando el análisis pasa a otra etapa, la página se desplaza lo justo para que esa etapa quede visible (con movimiento suave, o de golpe si tienes activada la preferencia de reducir movimiento). Si ya se ve entera, no se mueve nada; si acabas de desplazarte tú (rueda, dedo o teclado) en los últimos 3 segundos, no te arrastra y vuelve a seguirla en el siguiente cambio. El foco del teclado nunca se mueve: así un lector de pantalla o quien navega con teclado no se ve interrumpido (el aviso de cada cambio ya lo da la región de estado). La etapa en curso lleva además un anillo que gira alrededor de su icono para que no parezca detenida; con reducir movimiento el anillo queda quieto, parcial y fijo.

**Al terminar**, el informe se abre solo, sin recargar la página. El foco del teclado pasa al título del informe y un lector de pantalla oye «El análisis ha terminado. Se muestra el informe de <dominio>.». Si el análisis no se pudo terminar, no hay informe: se explica el motivo en lenguaje llano y se ofrecen **Solicitar de nuevo** y **Consultar historial**. El botón «Atrás» no vuelve a un análisis ya terminado.

## 3. El informe, bloque a bloque

![Cabecera y veredicto del informe, con la nota, los recuentos y el primer bloque](img/public-audit-v2/informe.jpg)

El informe se lee de arriba abajo, en bloques, sin índice ni saltos internos. Cada bloque tiene un título llano, una breve explicación («Qué significa») y, cuando hay mucho detalle, un **plegable técnico** que empieza cerrado. Un bloque sin datos no se muestra.

Orden de los bloques:

1. **Cabecera y veredicto.** El dominio, el destino final observado, la fecha y la nota («Evaluación global: N de 100»), con el pie «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.» y el recuento de cuántos hechos hay en cada nivel. Justo debajo de la nota global aparece «Notas por partes»: Privacidad, Cumplimiento legal, Rendimiento, Accesibilidad, Seguridad y Transparencia, cada una con un anillo discontinuo vacío y una etiqueta neutra: «Previsto» en Seguridad y Transparencia (aún sin metodología definida) y «Próximamente» en las otras cuatro. Lleva el subtítulo «Dimensiones previstas para futuras versiones de la evaluación.» y un aviso fijo: «Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.» No lleva números, no cuenta como «Comprobaciones sin medir» y se muestra igual con o sin nota global. Cuando el informe publica las notas por parte, Privacidad, Cumplimiento legal y Rendimiento muestran su propio anillo con la nota («Privacidad: 85 de 100»); una parte que no corresponde al sitio dice «No aplica a este sitio o servicio.» y una que no se pudo medir dice «No se pudo completar la medición de esta parte en este informe.», sin cifra y sin contar como cero. En ese caso el subtítulo es «Resultado de las partes que se han medido en este informe. Las demás partes no se calculan por separado en esta versión de la evaluación.» y el aviso, «Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe. La evaluación global se calcula únicamente con las partes medidas y se indica como provisional cuando falta una parte que corresponde al sitio.» Si Privacidad, Cumplimiento legal o Rendimiento no se pudieron medir, la nota global, cuando la hay, se marca como «Provisional». Un informe con nota no provisional y alguna de esas partes sin medir, calculado antes de esta regla, conserva el aviso «Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe y no modifica la evaluación global.». Accesibilidad, Seguridad y Transparencia siguen sin nota. Mientras la publicación de esas notas esté apagada, o si la cifra global se oculta por el aviso de HTTP sin cifrar, se ve el resumen sin cifras descrito arriba.
2. **Incumplimientos legales acreditados.** Solo aparecen si la evidencia medida demuestra una conducta prohibida. Se muestran siempre desplegados y con su descargo: es un hecho medido, no una resolución sancionadora.
3. **Normativa y procedimiento.** El texto legal común, tal cual, una sola vez.
4. **Pendiente de confirmar y pistas de revisión.** Cosas que se vieron pero que no bastan para afirmar un incumplimiento.
5. **Qué pasó antes y después de elegir.** El recorrido del aviso de cookies en sus cuatro momentos.
6. **Qué guarda tu navegador y con quién se conecta.** Cookies, almacenamiento y terceros antes de elegir y, si se pudo, tras rechazar. Detalle en [public-audit-v2-browser-state-view.md](public-audit-v2-browser-state-view.md).
7. **Datos y destinatarios.** Qué tipos de datos viajan y a quién.
8. **Opciones de interés legítimo.** Lo que el sitio ofrece al respecto, tal como lo publica el informe.
9. **Seguridad de la conexión.** Comprobaciones técnicas de la conexión y las cabeceras.
10. **Qué pudimos comprobar y qué no.** La cobertura: lo medido, lo no medido y los límites conocidos.
11. **Cómo se hizo.** Cronología, redirecciones y versiones, en un plegable técnico. Si el informe incluye reconocimiento visual asistido por IA, un descargo breve queda visible antes del plegable y el descargo completo va dentro.
12. **De dónde sale lo que ves.** Las fuentes, como texto.

Al final de la cabecera hay un enlace **Ver otros informes de <dominio>** que lleva al historial.

### Estados en lenguaje llano

Cada comprobación usa uno de estos rótulos. Ninguno dice que un sitio «cumple» o «es seguro».

| Rótulo | Qué significa |
| --- | --- |
| Medido | Lo comprobamos y el resultado es el que ves. |
| No medido | No pudimos comprobarlo esta vez. No cuenta ni a favor ni en contra. |
| Incompleto | Comprobamos una parte; lo que falta se indica. |
| No evaluable | La web no permitió comprobarlo (por ejemplo, un muro o un error). No cuenta a favor. |
| No se completó | El paso se interrumpió; se indica el motivo. |

### Los niveles de resultado

| Nivel | Cómo leerlo |
| --- | --- |
| Incumplimiento legal acreditado | La evidencia medida demuestra directamente una conducta prohibida. Es el único nivel que se muestra en rojo. |
| Pendiente de confirmar | Hay indicios, pero falta confirmarlos. No se presentan como incumplimiento. |
| Hecho medido | Algo observado, sin juicio legal. |
| Pista de revisión | Una sugerencia para que una persona revise; no es una conclusión. |

### Cómo se lee: resumen arriba, detalle debajo

Primero el veredicto (la frase del resumen, la nota o «Sin nota» y, si es «Provisional», por qué), las notas por partes con su estado («Medida», «No evaluada» o «No aplica», este último solo si el informe lo declara) y hasta tres hallazgos acreditados, ordenados por la severidad del informe, con un botón que lleva a cada uno en el detalle. Debajo, el detalle completo. Los bloques de estado del navegador, datos y destinatarios, seguridad de la conexión, cobertura y fuentes empiezan plegados: «Ver el detalle» los abre. Los incumplimientos acreditados, la normativa, lo pendiente de confirmar, el recorrido del consentimiento, el interés legítimo, el rendimiento y la accesibilidad no se pliegan.

### Los plegables técnicos

Todo el detalle técnico (tablas de cookies y peticiones, cronología, versiones, cabeceras, base de la nota) está en plegables que empiezan **cerrados**. Se abren con teclado o con el ratón; usan lenguaje técnico a propósito. Lo importante para leer el informe está fuera de ellos. Un incumplimiento legal acreditado nunca va dentro de un plegable.

### Cómo leer la evaluación global

- Es una **nota de 0 a 100 sobre lo que se pudo comprobar desde fuera**. No es una certificación ni un sello, y no garantiza la seguridad completa del sitio.
- **Una comprobación «No medida» no cuenta a favor ni en contra**, pero si falta una parte que corresponde al sitio la nota es «Provisional»: el peso de esa parte se excluye y los de las partes medidas se renormalizan.
- Si falta una de las dos mediciones de rendimiento (móvil o escritorio), el informe lo dice: «La evaluación global es provisional porque falta una medición de rendimiento correspondiente a este sitio. La nota se ha calculado únicamente con las partes disponibles.» Una nota provisional no entra en rankings ni comparativas; el historial la marca «Provisional» junto a la cifra y la cabecera del informe deja de decir «Completo».
- Si la evidencia no basta para calcularla, el informe dice «Nota no disponible con la evidencia actual» en vez de inventar una cifra. Debajo, la lista «Qué faltó para calcular la nota» nombra cada observación esencial no completada (consentimiento y cabeceras) con su causa en lenguaje llano y, plegado, el detalle técnico.
- Un incumplimiento legal acreditado **limita la nota máxima posible**. Cuando hay cifra, los límites por severidad aparecen en el veredicto con su explicación (sin cifra no se muestra ningún texto sobre la nota); la «Severidad del informe (criterio interno)» es un criterio de la nota, no la calificación legal.
- Un informe «Terminado con partes sin comprobar» conserva ese estado y los motivos: indica qué faltó, y la nota puede no estar disponible.
- «Cómo se formó la nota», dentro de un plegable cerrado, detalla qué pesó en el cálculo.

## 4. Historial

![Vista «Consultar historial»: formulario de dominio y lista de informes con fecha, estado y nota](img/public-audit-v2/historial.jpg)

Escribe un dominio y pulsa **Buscar informes**: verás hasta 12 informes, del más reciente al más antiguo, con la fecha y la hora de Madrid, un estado llano («Completado» o «Terminado con partes sin comprobar») y la «Evaluación global: N de 100» o «Sin nota · no se pudo comprobar lo suficiente». Si no hay informes, se explica y se ofrece **Solicitar análisis**. Consultar el historial no inicia ninguna auditoría. Más detalles en [public-audit-v2-read-only-entry.md](public-audit-v2-read-only-entry.md).

## Para quien desarrolla

- El código vive en `apps/desarrollo-seguro/web/src/public-audit-v2/`: `ui/` (primitivas reutilizables), `copy/` (textos), `progress/` (vista de progreso) y `report/` (registro de bloques y un directorio `blocks/` con un presentador puro, un componente y su SCSS por bloque).
- Añadir un bloque es añadir una definición en `report/report-block-registry.tsx`; el orden de lectura es el campo `order`.
- La API devuelve `scoreV3` cuando el informe lo trae. En el historial, `score` es la nota de `scoreV3` con `methodology: "current"` y la nota V2 con `methodology: "previous"` (informes sin `scoreV3`, antiguos o con la bandera apagada). La presentación todavía muestra la V2; el cambio de vista es una tarea aparte.
- Las vistas se comprueban con pruebas unitarias, con el recorrido completo en Chromium (`e2e/public-audit-v2-journey.spec.ts`) y con Lighthouse en laboratorio (ver [ci-cd.md](ci-cd.md)).

## Análisis fallido

Si un análisis termina en `failed`, la pantalla de seguimiento muestra «No se pudo terminar», la causa según la categoría
cerrada del fallo (literales aprobados por el abogado; sin categoría, «No se pudo determinar la causa del fallo de la
observación.»), la frase «El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» solo
cuando el fallo impide concluir y el literal de la causa no la incluye ya, y «De este intento no se emite informe ni nota.». No se muestra el código interno.
«Reintentar» pide un análisis nuevo del mismo dominio y abre su seguimiento; nunca se reintenta solo. Especificación:
`agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md`, sección 9.
