# Runner local de SonarQube

## Propósito y alcance

`pnpm quality:sonar` debe completar cobertura y enviar el análisis a la instancia
SonarQube Community local desde el contenedor Alpine arm64 de desarrollo. El error
actual ocurre porque `@sonar/scan` no provisiona un JRE para Alpine arm64. El fix
instala Java 21 headless solo en el target `development` y desactiva el
aprovisionamiento automático de JRE al invocar el scanner, que así usa el runtime
local. El análisis conserva la cobertura generada y corrige el alcance de fuentes
para evitar aprobar con cero archivos indexados.

La primera ejecución en el worktree `uxui` reveló que JGit no podía resolver
correctamente sus exclusiones SCM desde el contenedor: publicaba un Quality Gate
verde con cero archivos. La configuración desactiva solo las exclusiones SCM,
mantiene la ruta de fuentes acotada a `apps/desarrollo-seguro` y replica de forma
explícita en `sonar.exclusions` los patrones de artefactos, secretos y tests que
se ignoran en Git. No se asigna el mismo árbol a `sonar.tests`, ya que los tests
están co-localizados con el código.

## Límites de privacidad y ejecución

- Mantener la instancia local, con telemetría del servidor desactivada. El código y
  los informes LCOV solo pueden llegar a esa instancia local.
- Añadir `openjdk21-jre-headless` exclusivamente al target `development`; no debe
  entrar en ninguna imagen de producción.
- La instancia Sonar se mantiene local, con telemetría del servidor desactivada.
  El análisis solo transmite código e informes LCOV a `127.0.0.1:9000` según la
  configuración local existente. No se añaden cookies, telemetría ni llamadas a
  terceros durante el análisis.
- El paquete oficial Alpine `openjdk21-jre-headless` está publicado bajo
  GPL-2.0-with-classpath-exception, no tiene coste de licencia y no envía datos.
  Se instala desde los repositorios Alpine al construir la imagen de desarrollo.
  [Ficha oficial del paquete Alpine 3.24 aarch64](https://pkgs.alpinelinux.org/package/v3.24/community/aarch64/openjdk21-jre-headless).
- No se instala una dependencia npm nueva ni se cambia ninguna imagen de producción.
- Leer `SONAR_TOKEN` del archivo local ignorado por Git, pasarlo solo como variable
  de entorno al scanner y no imprimirlo ni incluirlo en argumentos.
- Procedimiento recurrente versionado: `scripts/run-sonarqube-scan.sh`. Crea el
  snapshot temporal (exclusiones de `.git`, `node_modules`, `.env*`, secretos y claves (`.secrets`, `.audit-secrets`, `.npmrc`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa*`, `id_ed25519*`) a cualquier profundidad, `.pnpm-store`,
  `.scannerwork`, `test-results`, `dist` y `desarrolloseguro.worktrees`), ejecuta el
  contenedor efímero etiquetado `com.desarrolloseguro.ephemeral` con el snapshot en
  solo lectura, extrae solo `SONAR_TOKEN` y borra el snapshot en `EXIT`. Debe fallar
  con mensaje si faltan el token, la imagen, el servidor `UP` o los LCOV.
  En Linux/WSL el contenedor usa `--network host` y alcanza Sonar en
  `127.0.0.1:9000`; en macOS (Docker Desktop) usa `host.docker.internal:9000`.
  La elección la hacen `sonar_host_url_for_os` y `docker_network_for_os`, probadas
  en `scripts/run-sonarqube-scan.spec.mjs`.
- El stack de SonarQube local tiene un único nombre de proyecto Compose
  (`desarrolloseguro-sonar`, fijado en `compose.sonarqube.local.yaml`) y es compartido
  por todos los worktrees; no se crean stacks ni volúmenes por directorio.
- En el snapshot del contenedor, aceptar `SONAR_TOKEN` ya pasado por el entorno;
  el snapshot excluye `.env*`. Cuando se ejecuta en el host sin esa variable, se
  permite la lectura del archivo local ignorado por Git.
- Invocar directamente `node_modules/.bin/sonar-scanner-npm` desde el workspace
  aislado. No usar `pnpm exec`, `pnpm dlx`, ni ninguna orden que pueda verificar,
  restaurar o ejecutar lifecycle scripts de dependencias durante el escaneo. Si
  el binario fijado no existe, fallar con diagnóstico y preparar las dependencias
  por separado usando la ruta autorizada.

## Procedimiento de arranque y parada por escaneo

Con memoria limitada, SonarQube se mantiene parado entre análisis:

- Antes de cada escaneo: `docker start` de la base de datos
  `desarrolloseguro-sonar-development-security-sonar-database-1` y luego del
  servidor `desarrolloseguro-sonar-development-security-sonarqube-1`; esperar
  a que `http://localhost:9000/api/system/status` diga `UP` (sin credenciales).
- Los escaneos pendientes se hacen seguidos, uno cada vez, para arrancar una sola vez.
- Al terminar, también si falla, `docker stop` de ambos contenedores. Nunca
  `docker rm`, nunca tocar volúmenes ni los contenedores `grumphya-*`.
- El procedimiento completo está en `doc/sonarqube-local.md`.

## Criterios de aceptación

1. `pnpm quality:sonar` conserva la generación previa de cobertura y finaliza con
   el Quality Gate devuelto por el SonarQube local.
2. El scanner npm arranca sobre Alpine arm64 con Java 21 headless y
   `sonar.scanner.skipJreProvisioning=true`; no intenta provisionar un JRE
   incompatible con musl.
3. Java está presente solo en el target `development`; las imágenes finales de
   producción no contienen Java ni el paquete.
4. Sonar indexa al menos un archivo fuente real de
   `apps/desarrollo-seguro`; no se acepta un análisis con cero archivos aunque
   el servidor reporte el Quality Gate como aprobado. `sonar.scm.exclusions.disabled`
   puede usarse porque `sonar.exclusions` replica explícitamente los patrones de
   ignorados relevantes para fuentes, tests, artefactos y secretos. Los tests
   co-localizados se excluyen por patrón y no se configura un árbol de tests
   superpuesto.
5. Se mantienen la clave `desarrollo-seguro`, la espera del Quality Gate y los
   cinco informes LCOV configurados en `sonar-project.properties`.
6. Los fallos de Java, token, red/servidor y scanner tienen
   diagnósticos explícitos y código de salida distinto de cero; nunca se convierten
   en éxito ni imprimen secretos.
7. El scanner se ejecuta desde el binario local, sin iniciar pnpm ni contactar
   registros de paquetes durante el análisis.
8. Las pruebas automatizadas verifican detección de Java, manejo del token sin
   argumentos, ausencia de invocación a pnpm y propagación del código de salida. La ejecución integrada termina
   con un análisis real en el SonarQube local y un Quality Gate visible.
