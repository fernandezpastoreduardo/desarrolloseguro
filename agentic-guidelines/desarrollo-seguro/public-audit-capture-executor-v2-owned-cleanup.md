# Cleanup ownership-checked del executor V2

## Objetivo y límites

Ampliar el cleanup LAB V2 existente para que su manifest admita el executor
`public-audit-executor-v2` junto con fixture/proxy y elimine el run completo
antes de retirar el sentinel. El executor se detiene y elimina primero, después
proxy y fixture, luego las redes vacías y, solo tras inspección final completa,
el sentinel.

Los manifests históricos de support-run con fixture/proxy siguen válidos. Se
permite inventario parcial de cualquier subconjunto de roles previstos para
reconciliar creaciones ambiguas, pero no recursos desconocidos ni IDs/labels
ajenos. Sin invocar Docker real; sin cambios a producción, Grumphya, auditoría
privada, scheduler, sellos o certificación.

## Reglas de ownership y orden

1. Aceptar descriptor de container exacto, como máximo uno por rol, para
   `fixture`, `proxy` y `public-audit-executor-v2`. El nombre, runId y rol deben
   coincidir con `createLabExecutorV2NetworkPlan`; IDs completos y únicos.
2. `listRunInventory` debe correlacionar todos los containers/nets etiquetados
   del run contra el manifest. Executor sin descriptor, label malformada,
   nombre canónico ajeno o resource sobrante bloquea todas las mutaciones del
   cleanup y conserva el sentinel; no se limpian parcialmente los demás peers
   conocidos en presencia de un recurso run-labeled no registrado.
3. La inspección canónica incluye los nombres de fixture, proxy y executor, más
   las dos redes; se exige absence exacta antes de retirar sentinel.
4. El adapter de Docker inspecciona el executor por ID y valida label run/role,
   nombre, estado permitido y full ID antes de `stop`/`rm`. Nunca usa nombre,
   filtros o ID parcial para borrar. `stop` tiene el mismo grace fijo de 3s; `rm`
   no lleva `--force`.
5. Orden de containers: executor → proxy → fixture. Redes: browser → fixture;
   cada red solo se elimina tras inspección por ID confirmando pertenencia del
   run, configuración interna exacta y `Containers` vacío.
6. El sentinel solo se retira si el manifest, inventory, inspección final,
   nombres canónicos y outcomes de todos los recursos confirman el run vacío.
   Cualquier incertidumbre conserva sentinel y permite retry idempotente.
7. El cleanup no modifica tags/imágenes base, stacks/containers ajenos, ni
   directorios de otros runs. Diagnósticos permiten solo códigos allowlisted.

## Aceptación y pruebas

- TDD cubre support legacy fixture/proxy sin cambios de contrato y manifest con
  executor completo o parcial.
- Contract tests prueban orden exacto executor→proxy→fixture→redes→sentinel,
  inspector por ID, estados running/created/exited, y absent canónico.
- Mutaciones de ID/nombre/run label/role label, inventory extra o canónico
  ocupado bloquean la eliminación no atribuible, conservan sentinel y exponen
  solo fallo seguro.
- Cleanup de executor que falla al detener/eliminar o inspeccionar, redes aún
  con peers, inventario incierto o sentinel ocupado no informa `cleanupComplete`;
  un retry seguro puede terminar el cleanup.
- Pasan tests LAB completos, lint, typecheck y `git diff --check` sin Docker real.

## Fuera de alcance

No compone el cleanup con el support-run callback ni ejecuta un run. No inicia
Chromium/egress, no integra bridge/captura, API/Worker, persistencia, Luna,
informe, CI o deploy.
