# Lifecycle de attach del fixture y conexión del proxy V2

## Objetivo y límites

Componer el attach/readiness del fixture ya validado con la inspección efectiva
de Docker y la conexión secundaria del proxy a `browser-network`. Emitir el
recibo `fixture-running-proxy-connected` solo después de reinspeccionar redes y
containers y validar toda la topología con
`verifyLabExecutorV2FixtureRuntimeInspection`.

Este incremento no arranca proxy, Chromium o executor; no abre conexiones TLS,
no ejecuta tráfico de dominio, no habilita egress público y no conecta el
runtime con Worker productivo. El lifecycle real de Docker se valida en tarea
separada contra Engine local con imágenes presentes. No altera V1, producción,
Grumphya, auditoría privada, scheduler, certificación o sellos.

## Entradas verificadas

- `runId`, plan V2 canónico, asignaciones IPAM, digests de imágenes,
  identidad fixture/certificado y manifest completo pertenecientes a una única
  ejecución del coordinador `support-created`.
- Un cliente local Docker validado, el handle de attach ya existente y puertos
  explícitos para inspección, conexión, reinspección y cleanup ownership-
  checked. No aceptar un objeto `{run}` arbitrario como cliente productivo.
- Las inspecciones se obtienen en el momento de uso; nunca aceptar un recibo
  `fixture-running-proxy-connected` o snapshots post-start construidos por el
  caller como evidencia.

## Orden obligatorio

1. Validar `support-created` y el plan/manifest/IDs/IPs/labels de esa ejecución.
2. Iniciar solo el fixture mediante el lifecycle attach con ID completo. Exigir
   marker exacto y conservar el handle vivo.
3. Inspeccionar en Docker el fixture activo, el proxy aún `created` y las dos
   redes según sus IDs exactos. Validar que el fixture tiene únicamente su
   endpoint fixture y que el proxy solo está conectado a `fixture-network`, en
   las IPs y aliases del plan. No conectar nada si la lectura diverge.
4. Conectar el proxy por ID completo únicamente a `browser-network`, con `--ip`
   y alias `public-capture-proxy` fijados por el plan. Usar `execFile`, sin
   shell, timeout de operación y endpoint Docker local ya validado.
5. Reinspeccionar ambos containers y redes desde Docker. Verificar el recibo
   con `verifyLabExecutorV2FixtureRuntimeInspection`. Solo si pasa, devolver un
   recibo allowlisted y congelado con fase
   `fixture-running-proxy-connected` junto al handle vivo.
6. El cierre terminal ejecuta el cleanup ownership-checked del run completo,
   espera inventario vacío y retirada de sentinel y luego termina el proceso
   local attach según su lifecycle. Un caller no puede falsificar el cleanup.
   El cleanup decide retirar el sentinel solo después de confirmar el estado
   terminal completo; ante discrepancia o incertidumbre lo conserva. Si no
   confirma inventario vacío, el resultado expone un handle limitado que admite
   un nuevo intento de reconciliación.

No iniciar proxy en esta tarea. Una tarea posterior consumirá el recibo
verificado para iniciar/attach proxy, validar readiness y CONNECT/egress
sintéticos; ninguna etapa puede saltarse una inspección intermedia.

## Errores, carreras y privacidad

- Una excepción, timeout, abort, divergencia de identidad/topología o resultado
  Docker incierto devuelve solo códigos de fallo allowlisted.
- Si fixture start o `network connect` pudo aplicarse pese a un fallo local,
  reconciliar mediante inspecciones actuales y ejecutar cleanup de recursos con
  IDs/labels ownership-checked. Con incertidumbre se preserva el sentinel y no
  se declara cleanup completo ni readiness.
- No matar el proceso attach local antes de que Docker confirme la detención o
  ausencia del fixture. No eliminar recursos ajenos ni usar selectores/nombres
  para mutaciones.
- No retener ni publicar stdout adicional, stderr, errores crudos, variables,
  paths, credenciales, IDs ajenos o datos de navegación. El recibo solo contiene
  las proyecciones allowlisted del verificador.
- Los deadlines usan reloj monotónico; el timeout de startup no se reinicia al
  pasar entre preflight, attach, inspección y conexión.

## Contratos de aceptación

1. Tests contractuales TDD demuestran orden exacto: `support-created` → fixture
   attach/marker → inspección pre-connect → un connect por ID completo con IP y
   alias canónicos → reinspección → verificador → recibo.
2. Mutation tests rechazan ID, digest, subnet, gateway, IP, alias, endpoint,
   estado, peer, label, command, mounts, hardening, puertos o configuración
   desviados antes de permitir la mutación siguiente.
3. Errores antes/después de start/connect, respuestas perdidas, abort y timeout
   prueban reconciliación, cleanup único, sentinel preservado ante incertidumbre
   y ausencia de recibo exitoso.
   Los tests prueban además que un fallo posterior a readiness usa cleanup
   conservador y que el handle admite retry si la primera limpieza es incierta.
4. El resultado no contiene datos raw, secrets, paths ni texto del daemon; los
   handles no exponen el cliente Docker ni callbacks de mutación.
5. Pasan contrato focal, suite LAB, lint/typecheck aplicables y
   `git diff --check`. La prueba real con Engine local permanece gate separado:
   UUID nuevo, digest ya presente, inventario inicial/final run vacío y ningún
   dominio externo.
6. Tras implementación, documentar el lifecycle y límites terminados en
   `doc/`; no marcar el runtime productivo listo hasta conectar el executor V2,
   completar ambas ramas y el recorrido T12-E.
