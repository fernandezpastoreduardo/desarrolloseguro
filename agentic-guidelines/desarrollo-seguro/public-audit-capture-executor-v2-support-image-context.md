# Contexto curado del runtime fixture/proxy V2

## Objetivo y límites

Incluir en el contexto de imagen LAB V2 los procesos dedicados fixture y proxy
ya especificados, para que el runner futuro pueda invocarlos desde el container
curado sin montar el repositorio ni dependencias del host.

Este incremento solo cambia la allowlist/hash del contexto temporal y sus
contratos. No construye ni arranca Docker, no cambia el entrypoint/CMD por
defecto del executor, no implementa los argumentos de creación fixture/proxy y
no conecta el lifecycle. No añade dependencias npm ni modifica V1.

## Fuentes runtime exactas

Copiar solo estos cuatro módulos fuente regulares desde el árbol del Worker:

- `scripts/public-audit-lab/lab-executor-v2-fixture.mjs`
- `scripts/public-audit-lab/lab-executor-v2-fixture-entrypoint.mjs`
- `scripts/public-audit-lab/lab-executor-v2-proxy.mjs`
- `scripts/public-audit-lab/lab-executor-v2-proxy-entrypoint.mjs`

Sus importaciones runtime son módulos `node:` o una de estas fuentes exactas.
No copiar sus archivos `.contract.mjs`, el repo, `dist/` adicional,
`node_modules` del host, certificados, claves, `.env`, ni otros archivos LAB.
El manifest temporal SHA-256 incluye los cuatro archivos y el verificador
comprueba el set completo de rutas `scripts/`, no solo la presencia de mínimos;
un archivo agregado, faltante, symlink o byte distinto invalida el contexto,
incluso si alguien añade también su hash al manifest.

La imagen sigue declarando el entrypoint y comando executor exactos de
`Dockerfile.executor-v2`. El runner podrá invocar después los procesos auxiliares
con `node` y el path fijo correspondiente como override de container por rol;
las inspecciones de fixture/proxy deberán comprobar esas identidades antes de
arrancarlos. Este cambio del contexto no autoriza tal override ni arranque.

## Criterios de aceptación

- El contexto se crea con los cuatro archivos fuente indicados y ninguno de los
  dos contratos ni otras fuentes fixture/proxy.
- Las pruebas eliminan cada fuente de manera independiente y el verificador
  rechaza cada omission; cambian sus bytes para comprobar el hash; y agregan un
  quinto script incluso con un hash coherente al manifest para comprobar el
  allowlist exacto.
- El contexto verifica el digest base, el bundle Playwright bloqueado, el
  runtime Core/Worker ya allowlisted, el entrypoint y comando executor
  actuales y los hashes SHA-256. Se conservan las puertas existentes contra
  extras, symlinks y alteración de archivos.
- Aceptación: contratos de contexto, `pnpm --filter @desarrolloseguro/worker
  test:lab`, lint Worker y `git diff --check` verdes. No se ejecuta Docker en
  este incremento.
