# Driver V2 de rechazo de consentimiento

## Alcance

Definir e implementar primero el validador de autorización y la acción de
rechazo V2 como módulo comprobable por separado. Su seam acepta la decisión
estructurada del host, la evidencia saneada del prompt inicial y una operación
local que resuelve/revalida la referencia contra la interfaz actual. El módulo
solo autoriza un clic si se cumplen todas las precondiciones V2 y no reintenta.
La orquestación de rama que mantiene la Page entre checkpoint 0 y 1 se
implementará en un incremento posterior que conecte este módulo al navegador.

Este incremento no ejecuta todavía el navegador ni compone checkpoint 0/1; no
acepta cookies, no retira consentimiento, no recarga,
rellena ni envía formularios, no recorre enlaces, no ejecuta acciones de
escritura y no integra el recorrido con Luna, la cola pública, API,
persistencia o informe. La decisión llega por un puerto tipado del Worker, sin
que el driver llame directamente a un modelo. No reutiliza contratos ni
fallbacks V1.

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

## Criterios de aceptación

1. Pruebas de contrato para las combinaciones de intent, certainty, controlRef,
   prompt y fase permitidas; toda entrada no exacta falla cerrada sin invocar
   la operación local de clic.
2. Pruebas negativas para ausencia/ambigüedad, intent incorrecto, certeza
   incierta, control stale/duplicado/oculto/deshabilitado, click incierto,
   aborto, deadline, cuota y fallo de cleanup. Ninguno emite checkpoint 1.
3. La prueba de revalidación del navegador y recorrido Chromium quedan como
   aceptación obligatoria del incremento posterior de orquestación; no declarar
   este módulo como flujo completo de rechazo.
4. Completar pruebas Worker afectadas, typecheck, lint y `git diff --check`.
   Mantener la integración con Luna/cola/API/persistencia y aceptación/retirada
   fuera del alcance de este incremento.
5. Documentar para agentes aquí y el comportamiento terminado en `doc/`; no
   declarar cobertura completa de consentimiento ni modificar reglas de nota.
