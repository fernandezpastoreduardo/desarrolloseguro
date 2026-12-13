# Limpieza ownership-checked del soporte V2

## Objetivo y límites

Definir la orquestación de cleanup para los containers fixture/proxy y las dos
redes internas V2. La función es independiente del CLI: recibe un puerto de
operaciones Docker con proyecciones seguras y nunca ejecuta shell ni crea
recursos. El adaptador de Docker concreto tendrá un contrato posterior. No
elimina la imagen local del LAB, certificados ni contextos temporales; su
retirada pertenece al cleanup final del build/run.

La limpieza debe poder llamarse aunque el attach de `docker start` haya fallado
o la petición original esté cancelada. El dueño del lifecycle cierra primero
los handles attach; el puerto `stopContainer` detiene el proceso del container
por su ID exacto si sigue vivo.

## Entrada y propiedad

- `plan` debe ser exactamente `createLabExecutorV2NetworkPlan({ runId })`.
- `resources` contiene exactamente claves `containers`, `networks` y
  `sentinel`. `containers` puede incluir cualquier subconjunto, incluso vacío,
  de fixture/proxy; `networks` cualquier subconjunto de fixture-network y
  browser-network. Cada recurso tiene ID Docker completo, nombre canónico y
  rol canónico. No hay IDs abreviados, aliases o selectores de borrado.
- `sentinel` es una network con ID completo y nombre
  `public-audit-v2-cleanup-sentinel-<runId>`. Su label exacta
  `org.desarrolloseguro.lab.sentinel` es `preserve-until-verified`; no tiene
  labels run/role. Se crea antes de las primeras mutaciones en el incremento
  lifecycle.
- El puerto `operations` permite listar containers/redes con el label exacto
  del `runId` (solo lectura) y verificar por nombre exacto la ausencia de los
  cuatro recursos canónicos `fixture-network`, `browser-network`, `fixture` y
  `proxy`; los containers se enumeran en todos los estados,
  incluidos los detenidos (`docker ps -a`). También inspecciona por ID, detiene
  un container por ID exacto con período de gracia de 3 segundos, retira por ID
  exacto sin `--force` y vuelve a inspeccionar para verificar ausencia. Cada
  operación Docker tiene timeout de 15 segundos. Si `stopContainer` vence por
  timeout, se reinspecciona por ID: solo un estado confirmado `exited` o `dead`
  permite continuar; `running`, `paused`, `restarting`, ausencia no confirmada,
  timeout de inspect o cualquier estado desconocido deja el recurso sin retirar
  y marca cleanup incompleto.
- Cada proyección tiene claves exactas y solo datos necesarios:
  container `{ id, name, runId, role, state }`, donde `state` es uno de
  `created`, `running`, `paused`, `restarting`, `exited` o `dead`; network
  `{ id, name, runId, role, driver, scope, internal, containerIds }`; inventario de run
  `{ containers: [{ id, name, role }], networks: [{ id, name, role }] }`;
  sentinel-network `{ id, name, type, driver, scope, internal, containerIds,
  labelValue, hasRunLabel, hasRoleLabel }`.
  Ausencia se expresa como `{ absent: true }`. No se aceptan raw Docker objects.

## Orden y reglas

1. Reconciliar inventario read-only con los IDs del manifest. Un recurso del
   run sin registrar o un manifest con identity discrepante es fallo de
   cleanup; nunca se elimina por label selector. Se puede continuar retirando
   recursos registrados cuya propiedad se valide individualmente.
2. Containers en orden inverso de creación (`proxy`, después `fixture`):
   inspeccionar ID completo, nombre y labels run/role exactos. Si está running,
   paused o restarting, detener por ID con `--time 3`, volver a inspeccionar y
   exigir `exited` o `dead`; luego retirar sin force y comprobar que el ID ya
   no existe. Para `created`, retirar directamente. Si ya está ausente, la
   retirada es idempotente. Un estado no allowlisted u ownership dudoso impide
   parar o retirar ese recurso.
3. Solo si todos los containers registrados están confirmados ausentes,
   inspeccionar redes en orden inverso de creación (`browser-network`, luego
   `fixture-network`). Exigir ID/nombre/labels exactos, `internal:true` y
   `containerIds:[]`, retirar por ID, y volver a inspeccionar ausencia. Nunca
   eliminar una red que conserva endpoints.
4. Verificar de nuevo por label que no quedan containers ni redes del run. Con
   inventario vacío, comprobar por inspección exacta que los cuatro nombres
   canónicos estén ausentes. Si alguno existe, tiene identidad/labels dudosas
   o su ausencia no se confirma, añadir un fallo y preservar sentinel. Solo
   cuando ambas comprobaciones confirmen ausencia, inspeccionar sentinel por
   ID, exigir `type: network`,
   nombre/label exactos, `driver: bridge`, `scope: local`, `internal: true`,
   cero `containerIds` y ausencia de labels run/role; retirarlo por ID exacto y
   verificar ausencia.
5. Si un paso falla o la identidad no cuadra, continuar únicamente con otros
   recursos registrados que todavía sea seguro limpiar; detener las etapas
   dependientes. Nunca eliminar el sentinel si queda cualquier recurso,
   endpoint, error de inspect/remove o incertidumbre. Devolver
   `cleanupComplete:false`, `sentinelPreserved:true` y solo códigos de fallo
   allowlisted, sin stderr, stdout ni causas raw.
6. En éxito, devolver `cleanupComplete:true`, `sentinelPreserved:false`, IDs y
   roles retirados por operaciones confirmadas y confirmación de inventario
   vacío. Los recursos que ya estaban ausentes cuentan para idempotencia, pero
   no se incluyen en las listas de retirados. Una excepción del puerto se reduce
   a un código fijo por etapa.

## Aceptación y pruebas

- Contratos Node con operaciones inyectadas verifican orden, ownership previo
  y posterior, stop antes de remove, removal por ID exacto, idempotencia por
  ausencia, timeout `3s` para stop y `15s` para operaciones, y sentinel al final.
- Mutar ID/nombre/labels/role/internal/peers, añadir recursos no registrados,
  dejar endpoints, fallar stop/remove/inspect/final inventory o alterar
  sentinel debe producir cleanup incompleto y preservar sentinel. No retornar
  stderr, stdout, mensajes, certificados o rutas.
- Mutar campos de identidad de network y sentinel individualmente debe impedir
  su retirada; un timeout de stop solo permite seguir si la inspección posterior
  confirma estado terminal. Una red o container que ya estaba ausente cuenta
  como ausente confirmado, no como retirado por esta ejecución.
- Un recurso creado con el nombre canónico pero sin label run, con label
  errónea o no inspeccionable impide retirar sentinel aunque el inventario por
  label aparezca vacío. El contrato comprueba el gate inmediatamente antes de
  `cleanSentinel`, para que la ausencia no dependa de un preflight externo.
  Docker no combina esa inspección con `network rm` en una operación atómica;
  la revalidación inmediata minimiza, pero no elimina, esa ventana TOCTOU.
- No se llaman Docker ni sockets en contratos. Worker completo, lint y
  `git diff --check` verdes. No implica cleanup del image/contexto, spawn de
  attach, arranque de fixture/proxy ni prueba real de Engine.
