# Las vistas de análisis y el informe V2 (`/app/v2/`)

Esta guía explica, para personas, qué ves en `/app/v2/` y cómo leerlo. Hay cuatro vistas, cada una con su propia dirección y su propio título principal:

| Vista | Dirección | Para qué sirve |
| --- | --- | --- |
| Solicitar análisis | `/app/v2/` | Pedir el análisis de un dominio. |
| Progreso | `/app/v2/?audit-job=<id>&audit-host=<dominio>` | Ver en qué paso va un análisis. |
| Informe | `/app/v2/?audit-report=<id>&audit-host=<dominio>` | Leer lo que se comprobó. |

Todas comparten la cabecera y el pie del sitio. Funcionan con teclado y con lector de pantalla, respetan el tema claro u oscuro de tu sistema (o el que elijas en la cabecera) y quitan las animaciones si tienes activado «reducir movimiento». No se guarda nada en tu navegador ni se usan cookies: el estado vive solo en la dirección y en la página abierta, así que puedes guardar o compartir el enlace.

## 1. Solicitar análisis

![Vista «Solicitar análisis»: campo de dominio, botón y tres pasos explicados](img/public-audit-v2/solicitar.jpg)

Escribe el dominio o pega la dirección de la web, pulsa **Auditar** o Enter. No hace falta cuenta. A la derecha se explica qué pasa: nos dices el dominio, lo observamos desde fuera y te damos el informe. Los detalles de operación están en [public-audit-v2-admission.md](public-audit-v2-admission.md).

## 2. Progreso

![Vista de progreso: cuatro pasos sobre una pantalla oscura y, al lado, lo que se está comprobando ahora](img/public-audit-v2/progreso.jpg)

Muestra cuatro pasos del análisis (**Conexión**, **Captura**, **Consentimiento** e **Informe**) sobre una «pantalla» oscura (también en tema claro) y, al lado, qué se está comprobando ahora. Al terminar un paso, el siguiente se marca «En curso» enseguida, sin esperar a que el servidor confirme su inicio, para que la pantalla no parezca parada; tras el último paso se explica que se está dejando listo el informe. El estado de cada paso va siempre en texto, nunca solo en color:

| Estado | Qué significa |
| --- | --- |
| Superado | El paso terminó; su resultado se verá en el informe. |
| En curso | Se está haciendo ahora. |
| Incompleto | Se comprobó una parte; el informe lo indicará. |
| No disponible | La web no lo permitió; el informe lo marcará como no comprobado. |
| No se completó | El paso se interrumpió. |
| Pendiente | Todavía no ha empezado. |
| Sin información | El análisis falló y el servicio no dice en qué paso se detuvo. |

Si el fallo de un paso llega a publicarse, ese paso dice «Este paso no se ha podido completar.». No hay un paso propio de análisis: hoy esa fase no se ejecuta.

No hay porcentajes ni tiempos estimados: solo se indica la hora de inicio y el tiempo transcurrido, que avanza cada segundo (un lector de pantalla no lo va anunciando). Al terminar, la misma línea dice cuánto duró y ya no cambia. La página se actualiza sola.

**La etapa en curso se mantiene a la vista.** Cuando el análisis pasa a otra etapa, la página se desplaza lo justo para que esa etapa quede visible (con movimiento suave, o de golpe si tienes activada la preferencia de reducir movimiento). Si ya se ve entera, no se mueve nada; si acabas de desplazarte tú (rueda, dedo o teclado) en los últimos 3 segundos, no te arrastra y vuelve a seguirla en el siguiente cambio. El foco del teclado nunca se mueve: así un lector de pantalla o quien navega con teclado no se ve interrumpido (el aviso de cada cambio ya lo da la región de estado). La etapa en curso lleva además un anillo que gira alrededor de su icono para que no parezca detenida; con reducir movimiento el anillo queda quieto, parcial y fijo.

**Al terminar**, el informe se abre solo, sin recargar la página. El foco del teclado pasa al título del informe y un lector de pantalla oye «El análisis ha terminado. Se muestra el informe de <dominio>.». Si el análisis no se pudo terminar, no hay informe: se explica el motivo en lenguaje llano y se ofrecen **Solicitar de nuevo** y **Consultar historial**. El botón «Atrás» no vuelve a un análisis ya terminado.

## 3. El informe, bloque a bloque

![Cabecera y veredicto del informe, con la nota, los recuentos y el primer bloque](img/public-audit-v2/informe.jpg)

El informe se lee de arriba abajo, en bloques, sin índice ni saltos internos. Cada bloque tiene un título llano, una breve explicación («Qué significa») y, cuando hay mucho detalle, un **plegable técnico** que empieza cerrado. Un bloque sin datos no se muestra.

Orden de los bloques:

1. **Cabecera y veredicto.** Primero, que solo se analiza la portada y cuándo (fecha y hora UTC); debajo, el dominio y la nota («Evaluación global: N de 100»), con el pie «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.» junto a un anillo compacto, con «Provisional» y las comprobaciones resueltas cuando proceda. Si falta una parte de la nota solo porque no se pudo probar qué pasa al rechazar, se dice ahí mismo en una frase; con otro motivo se muestra la frase completa. El destino final observado y «Lo que no se pudo medir no suma ni resta.» están en el bloque «Cómo se hizo». Más abajo, el recuento de cuántos hechos hay en cada nivel. Al final del resumen, «Qué puedes hacer» da como mucho un consejo, ligado a lo observado: con un hallazgo jurídico acreditado de seguimiento, solo que puedes reclamar ante la AEPD, con enlace a su sede; sin él, si el aviso ofrecía aceptar, pagar y «Configurar», que no comprobamos qué ocurre al usar «Configurar». Si no se da ninguno de los dos casos, el apartado no aparece.

Con el resumen aparece «Notas por partes», una fila por parte: Privacidad, Cumplimiento legal, Rendimiento, Accesibilidad, Seguridad y Transparencia. Cuando el informe publica las notas por parte, las filas se separan en dos grupos según lo que ese informe cuenta en su nota: las que puntúan y, debajo, «Aún no puntúan: no cambian la nota». Una parte con nota enseña la cifra y una barra («Privacidad: 85 de 100»); sin cifra no hay barra ni cero, solo su estado («No aplica», «No evaluada», «Próximamente», «Previsto» o «No puntúa en esta versión» con lo que salió). El alcance de la nota de privacidad va junto a su fila. Mientras la publicación de esas notas esté apagada, o si la cifra global se oculta por el aviso de HTTP sin cifrar, se ve una sola lista con «Próximamente» o «Previsto», sin números ni grupos, con el subtítulo «Dimensiones previstas para futuras versiones de la evaluación.» y el aviso «Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.»
2. **Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro.** Solo aparecen si la evidencia medida demuestra una conducta prohibida. Van justo después de la nota y sus límites, dentro del resumen, encabezados por su recuento y cada uno con una frase llana encima. Se muestran siempre desplegados y con su descargo: es un hecho medido, no una resolución sancionadora. No se repiten en «Lo más importante».
3. **Normativa y procedimiento.** El texto legal común, tal cual, una sola vez.
4. **Pendiente de confirmar y pistas de revisión.** Cosas que se vieron pero que no bastan para afirmar un incumplimiento.
5. **Qué pasó antes y después de elegir.** El recorrido del aviso de cookies en sus cuatro momentos.
6. **Qué guarda tu navegador y con quién se conecta.** Cookies, almacenamiento y terceros antes de elegir y, si se pudo, tras rechazar. Detalle en [public-audit-v2-browser-state-view.md](public-audit-v2-browser-state-view.md).
7. **Datos y destinatarios.** Qué tipos de datos viajan y a quién.
8. **Opciones de interés legítimo.** Lo que el sitio ofrece al respecto, tal como lo publica el informe.
9. **Seguridad de la conexión.** Comprobaciones técnicas de la conexión y las cabeceras, según lo medido al cargar la página. Que las fases posteriores del consentimiento no se capturen no las deja en «Incompleto»; un fallo en ellas sí.
10. **Qué pudimos comprobar y qué no.** La cobertura: lo medido, lo no medido y los límites conocidos.
11. **Cómo se hizo.** El destino final observado y «Lo que no se pudo medir no suma ni resta.», y en un plegable técnico la cronología, redirecciones y versiones. Si el informe incluye reconocimiento visual asistido por IA, un descargo breve queda visible antes del plegable y el descargo completo va dentro.
12. **De dónde sale lo que ves.** Las fuentes, como texto.

Encima del informe hay dos enlaces: **Analizar otra web** y **Volver a analizar esta** (la entrada con el dominio ya escrito).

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
| Hallazgo jurídico acreditado | La evidencia medida demuestra directamente una conducta prohibida. Es el único nivel que se muestra en rojo. |
| Pendiente de confirmar | Hay indicios, pero falta confirmarlos. No se presentan como incumplimiento. |
| Hecho medido | Algo observado, sin juicio legal. |
| Pista de revisión | Una sugerencia para que una persona revise; no es una conclusión. |

### Los plegables técnicos

Todo el detalle técnico (tablas de cookies y peticiones, cronología, versiones, cabeceras, base de la nota) está en plegables que empiezan **cerrados**. Se abren con teclado o con el ratón; usan lenguaje técnico a propósito. Lo importante para leer el informe está fuera de ellos. Un incumplimiento legal acreditado nunca va dentro de un plegable.

### Cómo leer la evaluación global

- Es una **nota de 0 a 100 sobre lo que se pudo comprobar desde fuera**. No es una certificación ni un sello, y no garantiza la seguridad completa del sitio.
- **Lo que no se pudo medir no suma ni resta.** Una comprobación «No medida» no mejora la nota ni la empeora.
- Si la evidencia no basta para calcularla, el informe dice «Nota no disponible con la evidencia actual» en vez de inventar una cifra. Debajo, la lista «Qué faltó para calcular la nota» nombra cada observación esencial no completada (consentimiento y cabeceras) con su causa en lenguaje llano y, plegado, el detalle técnico.
- Un incumplimiento legal acreditado **limita la nota máxima posible**. Los límites por severidad aparecen en el veredicto con su explicación; la «Severidad del informe (criterio interno)» es un criterio de la nota, no la calificación legal.
- Un informe «Terminado con partes sin comprobar» conserva ese estado y los motivos: indica qué faltó, y la nota puede no estar disponible.
- «Cómo se formó la nota», dentro de un plegable cerrado, detalla qué pesó en el cálculo de los informes con la metodología anterior. En los informes con la metodología actual no aparece; las notas por parte van junto a la cifra cuando el informe las publica.

## Para quien desarrolla

- El código vive en `apps/desarrollo-seguro/web/src/public-audit-v2/`: `ui/` (primitivas reutilizables), `copy/` (textos), `progress/` (vista de progreso) y `report/` (registro de bloques y un directorio `blocks/` con un presentador puro, un componente y su SCSS por bloque).
- Añadir un bloque es añadir una definición en `report/report-block-registry.tsx`; el orden de lectura es el campo `order`.
- La API devuelve `scoreV3` cuando el informe lo trae. En el historial, `score` es la nota de `scoreV3` con `methodology: "current"` y la nota V2 con `methodology: "previous"` (informes sin `scoreV3`, antiguos o con la bandera apagada). La presentación todavía muestra la V2; el cambio de vista es una tarea aparte.
- El veredicto se pinta primero y los bloques que van debajo se cargan justo después. Si esa segunda carga falla, el informe lo indica y ofrece volver a cargarlo.
- Las vistas se comprueban con pruebas unitarias, con el recorrido completo en Chromium (`e2e/public-audit-v2-journey.spec.ts`) y con Lighthouse en laboratorio (ver [ci-cd.md](ci-cd.md)).

## Análisis fallido

Si un análisis termina en `failed`, la pantalla de seguimiento muestra «No se pudo terminar», la causa según la categoría
cerrada del fallo (literales aprobados por el abogado; sin categoría, «No se pudo determinar la causa del fallo de la
observación.»), la frase «El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» solo
cuando el fallo impide concluir y el literal de la causa no la incluye ya, y «De este intento no se emite informe ni nota.». No se muestra el código interno.
«Reintentar» pide un análisis nuevo del mismo dominio y abre su seguimiento; nunca se reintenta solo. Especificación:
`agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md`, sección 9.

## Vistas por tema

La página del informe es un resumen; en «Ver con detalle» se abre cada tema en su propia vista, con la misma dirección más `audit-view=<tema>`. «Atrás» y recargar funcionan y no se vuelve a pedir el informe. **Cookies y aviso** (`cookies`) recorre en pasos lo observado al entrar, el aviso y lo observado tras rechazar, con las opciones de interés legítimo y los pendientes de ese tema.

**Con quién se conecta** (`conexiones`) dice a cuántos dominios de terceros se conectó el navegador, los agrupa por el servicio que reconoce el catálogo (el resto figura como no identificado; no se deduce por el nombre) y deja la lista dominio a dominio plegada.

Si la web declara qué datos recoge, el resumen lo destaca como Transparencia tras los hallazgos jurídicos (hoy el motor no publica ese dato y no se ve nada).

## Lo que se ve arriba

Bajo la nota y los hallazgos jurídicos, «Lo que debes saber» da una tarjeta corta por hecho, hasta un total de cuatro contando los jurídicos (que salen todos aunque lo superen y tienen su propia tarjeta). Orden: pagar o usar otro botón para rechazar; que no se exigía aviso; peticiones a terceros antes de elegir; más de 250 socios declarados; hallazgos técnicos (las cabeceras juntas, sin siglas); y el tiempo del contenido principal en móvil cuando se valora «Mala». El informe se dirige a quien visita: no trae consejos para el titular, salvo las dos frases «Qué hacer» de los literales aprobados. El contador «Comprobaciones sin medir» incluye las comprobaciones de la nota que no se pudieron hacer, y en «Notas por partes» se explica cuáles (salvo la frase que ya esté dicha bajo la nota). Si para rechazar en el primer paso hay que pagar, «Privacidad» solo tiene nota si hay algo que restar de lo observado antes de elegir (si no, «Sin nota»), la nota queda provisional y se dice que el comportamiento posterior al rechazo no se pudo comprobar.
