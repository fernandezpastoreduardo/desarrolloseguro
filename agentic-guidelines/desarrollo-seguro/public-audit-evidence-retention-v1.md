# Retención de originales de auditoría pública v1

> **Estado del piloto:** la purga de originales a 30 días queda aplazada porque
> el piloto no persiste originales. La retención de informes saneados se
> mantiene separada en 90 días. Véase
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance del incremento T08-E

Añadir una operación de limpieza al adaptador local de custodia para retirar
objetos cuyo `expiresAt` ya haya llegado. Esta pieza no agenda su propia
ejecución, no lee cuerpos para usuarios y no acredita borrado seguro del medio.
La orquestación periódica y el servicio aislado se definirán en otro incremento.

## Contrato

- La limpieza recibe una fecha UTC explícita para que su comportamiento sea
  determinista y comprobable; no acepta fechas inválidas.
- Solo considera runs y referencias UUID canónicas bajo el root configurado.
  Un nombre inesperado, symlink, sidecar ausente o metadata inválida detiene
  esa pasada con un resultado de integridad fallida; no se omite ni elimina
  evidencia cuya identidad o vencimiento no pueda verificarse.
- Antes de borrar un objeto valida permisos y estructura, identidad
  `runId`/`evidenceRef`, versión, fechas, tamaño y SHA-256 del cuerpo. Solo un
  objeto íntegro con `expiresAt <= now` puede eliminarse.
- El borrado elimina el directorio completo del objeto y verifica que ya no
  exista. Los directorios de run vacíos se eliminan después. No modifica
  informes históricos ni sus políticas de retención.
- La operación devuelve solo contadores seguros (`deletedArtifacts`,
  `retainedArtifacts`, `deletedRuns`) o un código categórico de fallo; nunca
  rutas, bytes, URLs o contenido del sidecar.
- Llamadas concurrentes en la misma instancia se serializan. Exclusión entre
  procesos y hosts es responsabilidad del proceso único de custodia y queda
  fuera de este adaptador.

## Aceptación T08-E

1. TDD demuestra conservación justo antes del vencimiento y borrado en el
   instante exacto y después de este.
2. No se elimina metadata o cuerpo corruptos, permisos inseguros, symlinks,
   nombres desconocidos ni directorios incompletos; se devuelve fallo seguro.
3. Se eliminan los runs vacíos y se conservan runs con artefactos vigentes.
4. Una segunda pasada no falla y devuelve cero eliminaciones.
5. Se prueban serialización local, respuesta sin rutas ni contenido y
   preservación de informes fuera del root de evidencia.
6. El paquete worker supera tests, contratos, typecheck, lint y build; el
   recorrido LAB-04 y las puertas SonarQube siguen pasando.

## Límites

Los tests locales verifican el comportamiento lógico en un directorio temporal
no cifrado. No prueban el programador, el servicio de custodia, permisos del
grupo de operaciones, el volumen dedicado ni borrado forense del dispositivo.
