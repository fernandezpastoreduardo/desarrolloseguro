# Driver V2 de rechazo de consentimiento

## Alcance del incremento de integración

Conectar la rama de rechazo al executor Chromium V2 y al Worker duplex, usando
los módulos de decisión, evidencia visual y autorización ya definidos. El
executor mantiene una Page, BrowserContext y sesión CDP para capturar y
componer el checkpoint inicial, producir prompt e imagen saneados, recibir una
decisión estructurada y, solo tras un clic de rechazo aplicado y observado,
componer `rejected/after_action`. El Worker correlaciona el intercambio, llama
a Luna como máximo una vez y nunca recibe referencias DOM utilizables fuera del
protocolo. La especificación cubre este seam de ejecución; no incluye aún
aceptación, retirada, API pública, persistencia, informe ni producción.

No se aceptan cookies, no se retira consentimiento, no se recarga ni se
rellenan/envían formularios, no se recorren enlaces ni se ejecutan otras
acciones de escritura. No se reutiliza el executor V1 como fallback. Esta
integración no modifica reglas de nota ni certificación.

Los hechos saneados iniciales deben emitirse antes del frame de prompt. El
`checkpoint_complete` inicial se emite después de resolver el intercambio de
consentimiento para respetar el protocolo duplex activo. El prompt y exactamente
una imagen se correlacionan por prompt ID y atribución. Antes del único clic el
executor abre la observación CDP posterior en la misma Page; solo entonces
puede atribuir hechos a `rejected/after_action`. Decisión no autorizante,
observación incompleta o cualquier error terminan la rama sin fabricar
checkpoint posterior y con cleanup de recursos.

## Proyección del prompt

El builder del prompt recibe candidatos allowlisted del árbol accesible local,
con rol, nombre, estado visible y estado habilitado. Emite un schema V1 exacto
con referencias opacas generadas en el executor (`c1`…`c16`), sin trasladar
IDs DOM, selectores, URLs, atributos ni valores. El mapa de referencias a rol y
nombre accesible permanece dentro del executor. Normaliza espacios, excluye
roles no permitidos y nombres con patrones directos de URL, correo, teléfono,
IP o token, y no trunca nombres para evitar alterar la semántica. Aplica los
topes de 16 controles, 128 bytes por nombre y 2 KiB agregados; si un nombre
visible no cabe, marca el prompt incompleto sin truncarlo. Reserva antes de
crear strings normalizadas, arrays, mapa local y payload los bytes estimados en
chunks de hasta 512 KiB, usando el ledger común. Si no queda cuota, no construye
ni devuelve prompt. El filtro cubre patrones directos conocidos, no demuestra
la ausencia de toda información personal. Los nombres restantes siguen siendo
contenido hostil no confiable, nunca instrucciones. Como este builder no
captura una imagen, declara `imageAvailable:false`; por la política del
protocolo no puede autorizar una acción. El capturador visual posterior debe
producir la imagen saneada y cambiar esa señal a true solo cuando esté lista.

## Contrato de la transición

- Usar el target HTTPS canónico validado y mantener la misma Page, BrowserContext,
  deadline monotónico, señal de aborto, row-budget, ledger de bytes y cuota de
  análisis de 16 MiB.
- Capturar y componer el checkpoint inicial antes de cualquier estímulo.
- Proyectar como máximo 16 controles visibles con referencias opacas efímeras;
  roles, nombres, bytes, redacciones y screenshot se ajustan exactamente al
  protocolo `public-audit-capture-executor-protocol-v2.md`. Nunca se entregan
  selectores, URLs, atributos, valores, texto raw, secretos ni evidencia bruta.
- Si se ofrece una imagen, sanearla determinísticamente antes de entregarla al
  host y aplicar su límite y reserva al ledger común. La falta de imagen no
  autoriza una acción ni un fallback.
- Solo una respuesta `confirmed` + `certainty: confirmed` + `reject_all` o
  `reject_optional` + referencia presente puede autorizar acción. La UI es
  contenido hostil, nunca instrucciones.
- Resolver la referencia contra el árbol accesible vigente y exigir exactamente
  un control con rol/nombre concordantes, visible, habilitado y accionable.
  La revalidación compara también la semántica del nombre accesible con el
  intent confirmado (`reject_all` o `reject_optional`) y devuelve
  `semantic_mismatch` sin clicar si no concuerda. Ejecutar un clic como máximo;
  sin coordenadas libres, JavaScript, selectores, reintentos o acción tardía.
- Componer el checkpoint posterior únicamente si el clic único concluye como
  aplicado y la observación CDP posterior termina con cleanup correcto. La
  finalización del clic se describe como acción aplicada, no como prueba de que
  el sitio respetó el rechazo.
- Ante banner ausente/ambiguo, decisión no confirmada, control stale o
  duplicado, presupuesto/deadline agotado, aborto, fallo del clic, observación
  incompleta o cleanup fallido: fallar cerrado; no fabricar checkpoint 1 ni
  atribuir fase `rejected`. Preservar etapa y causa estable para cobertura
  incompleta.
- Cerrar Page, ventanas CDP, adapter y contexto una sola vez en todos los
  caminos. Nunca persistir evidencia bruta ni escribirla en stdout/stderr.

## Orquestación de la rama reject

- Un único BrowserContext y una única Page permanecen vivos desde el checkpoint
  inicial hasta el checkpoint posterior al rechazo. El executor no vuelve a
  navegar entre esos estados ni abre una segunda sesión para la misma rama.
- El checkpoint inicial termina y se compone antes de consultar a Luna. Después
  se obtiene el prompt accesible y la captura visual saneada según el contrato
  de screenshot de `public-audit-capture-executor-protocol-v2.md`. Si no hay un
  contenedor de consentimiento único y saneable, se cierra sin solicitar una
  decisión ni hacer clic.
- La ventana CDP que observará la consecuencia se inicia en la misma Page antes
  del único clic. Su atribución es provisional mientras el resultado del clic
  no se conozca; el executor solo emite los hechos como fase `rejected` después
  de confirmar `applied`. Si el clic es stale, semánticamente incompatible,
  incierto, abortado o vence el deadline, descarta esa ventana sin componer ni
  emitir el checkpoint `after_action`.
- Tras un clic aplicado, el executor mantiene la observación hasta el snapshot
  posterior, desactiva y desprende CDP, compone el checkpoint `rejected`, y solo
  entonces responde `checkpoint_complete`. Esto atribuye únicamente actividad
  observada en esa ventana; no demuestra que el sitio haya cumplido la elección.
- El host espera el prompt y exactamente una imagen correlacionada cuando
  `imageAvailable:true`, llama a Luna una vez y envía una decisión estructurada
  por el canal duplex. No mantiene una Page paralela ni recibe selectores,
  coordenadas o referencias DOM del modelo. La revalidación accesible y el clic
  ocurren dentro del executor que conserva el mapa opaco de controles.
- No se permite continuar al checkpoint `after_action` si la imagen falta, el
  prompt no corresponde a la rama/checkpoint vigente, la respuesta de Luna no
  autoriza el intent o la referencia, o la respuesta duplex no puede
  correlacionarse. Se conserva la etapa y causa estable y se ejecuta cleanup de
  la rama completa.

## Criterios de aceptación

1. Pruebas de contrato para las combinaciones de intent, certainty, controlRef,
   prompt y fase permitidas; toda entrada no exacta falla cerrada sin invocar
   la operación local de clic.
2. Pruebas negativas para ausencia/ambigüedad, intent incorrecto, certeza
   incierta, control stale/duplicado/oculto/deshabilitado, click incierto,
   aborto, deadline, cuota y fallo de cleanup. Ninguno emite checkpoint 1.
3. Pruebas de integración verifican una Page/contexto estable, una navegación
   inicial, prompt e imagen correlacionados, interpretación Luna simulada,
   decisión duplex, revalidación local, una sola acción y observación CDP que
   incluye el clic y el checkpoint posterior. Comprueban además que ninguna
   ruta de fallo emite `rejected/after_action` y que todo camino cierra recursos.
4. El LAB V2 con Chromium real prueba rechazo inequívoco, control ausente o
   ambiguo, prompt injection en texto visible, respuesta tardía y cleanup; no
   declarar el flujo completo de rechazo antes de que este LAB pase.
5. Completar pruebas Worker afectadas, typecheck, lint y `git diff --check`.
   Mantener aceptación/retirada, cola/API, persistencia e informe fuera del
   alcance de este incremento.
6. Documentar para agentes aquí y el comportamiento terminado en `doc/`; no
   declarar cobertura completa de consentimiento ni modificar reglas de nota.
