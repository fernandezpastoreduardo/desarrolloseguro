# SonarQube Community Build local

Esta instancia sirve para analizar el repositorio en el equipo de desarrollo. No forma parte de la aplicación pública, de la pila del VPS ni de GitHub Actions. El código fuente y los informes de cobertura se envían únicamente al SonarQube local en `127.0.0.1`.

## Privacidad y aislamiento

- SonarQube Community Build 26.10.0.133078 usa una base PostgreSQL dedicada, con volumen propio y sin puerto publicado.
- La UI solo se publica en `127.0.0.1:9000`. PostgreSQL y SonarQube comparten una red interna; la interfaz local usa una red bridge adicional sin IP masquerading para no dar salida NAT a los contenedores.
- `SONAR_TELEMETRY_ENABLE=false` desactiva la telemetría del servidor. La imagen de SonarQube y la de PostgreSQL se descargan desde Docker Hub al preparar o actualizar el servicio, pero esos pasos no les envían el código fuente.
- El frontend público no integra SonarQube, analítica ni recursos de terceros. El navegador visita una instancia local de mismo origen; esto no cambia las cookies ni la política de privacidad de `desarrolloseguro.org`.
- El token de análisis no se guarda en Git ni en `sonar-project.properties`; se pasa mediante `SONAR_TOKEN` al proceso local.

## Un único stack para todos los worktrees

El archivo `compose.sonarqube.local.yaml` fija `name: desarrolloseguro-sonar`. Por eso todos los worktrees del repositorio comparten un único stack: los mismos contenedores `desarrolloseguro-sonar-*` y los mismos volúmenes `desarrolloseguro-sonar_*` (base de datos, datos, extensiones y logs). El histórico de análisis y el token viven ahí, no en cada worktree.

Sin ese nombre, Compose toma el nombre del directorio y cada worktree crearía su propio stack con volúmenes vacíos. No cambies `name:` sin migrar antes esos volúmenes. Los volúmenes `*_development-security-sonar*` de otros nombres de proyecto son restos de stacks anteriores; no los usa este stack.

## Arranque

Requiere Docker Desktop/Engine con recursos suficientes para SonarQube Community Build. SonarSource recomienda al menos 4 GB de RAM para una instancia pequeña.

```sh
cp .env.sonar.local.example .env.sonar.local
```

En el primer arranque, inicia el servicio y cambia la contraseña inicial `admin` en la UI. Crea el proyecto `Desarrollo Seguro` con clave `desarrollo-seguro` y genera un token de análisis limitado a ese proyecto. Guarda la contraseña administrativa y el token junto a la contraseña aleatoria de PostgreSQL en `.env.sonar.local`. El archivo está ignorado por Git; no lo añadas al repositorio.

```sh
docker compose --env-file .env.sonar.local -f compose.sonarqube.local.yaml up -d
```

Espera a que `http://127.0.0.1:9000/api/system/status` informe que el servicio está operativo. El ejemplo incluye nombres para los tres secretos; reemplaza todos sus valores. Para entrar como administrador, consulta la contraseña guardada localmente. El token debe tener alcance de análisis del proyecto.

## Analizar

Primero genera toda la cobertura en el worktree de trabajo:

```sh
pnpm test:coverage
```

Después ejecuta el análisis con el script versionado:

```sh
bash scripts/run-sonarqube-scan.sh
```

El script hace lo siguiente, en este orden, y falla con un mensaje claro si algo no está listo:

1. Comprueba que el token `SONAR_TOKEN` existe en `.env.sonar.local` (o en el entorno). Lo extrae solo esa variable; no lo imprime ni usa `--env-file`.
2. Comprueba que Docker responde y que existe la imagen `desarrolloseguro-dev:local`. Si falta, compílala con `docker build --target development -t desarrolloseguro-dev:local .`.
3. Comprueba que SonarQube local responde con estado `UP` en `127.0.0.1:9000`.
4. Comprueba que existen los informes LCOV de `sonar-project.properties`. Si falta alguno, ejecuta antes `pnpm test:coverage`.
5. Copia el repositorio a un snapshot temporal bajo `${TMPDIR:-/tmp}` excluyendo `.git` (directorio y archivo), `node_modules`, `.env*`, secretos (`.secrets`, `.audit-secrets`, `.npmrc`, claves `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa*`, `id_ed25519*`), `.pnpm-store`, `.scannerwork`, `test-results`, `dist` y `desarrolloseguro.worktrees`. Estas exclusiones aplican a cualquier profundidad del árbol. Los LCOV recién generados sí se conservan.
6. Arranca un contenedor efímero (`docker run --rm`, etiquetado `com.desarrolloseguro.ephemeral=sonar-scan-<marca>`) desde `desarrolloseguro-dev:local`, con el snapshot montado en solo lectura. Dentro copia el snapshot a `/tmp/sonar-scan`, enlaza `node_modules` desde la imagen y ejecuta `scripts/run-sonarqube-local.mjs` con `SONAR_HOST_URL=http://host.docker.internal:9000` en macOS. En Linux/WSL el contenedor usa `--network host` y `SONAR_HOST_URL=http://127.0.0.1:9000`, porque Sonar solo se publica en `127.0.0.1`.
7. Borra el snapshot al terminar, también si el análisis falla.

El código de salida es el del análisis. El resultado correcto muestra `QUALITY GATE STATUS: PASSED` y un número de archivos indexados mayor que cero; un gate verde sin fuentes no demuestra un análisis completo. Si el servidor, el token o una dependencia no están disponibles, el gate queda pendiente y no se da por aprobado.

El runner comprueba Java 21 dentro del contenedor y ejecuta directamente el binario bloqueado `node_modules/.bin/sonar-scanner-npm`. Java se instala solo en el entorno de desarrollo; las imágenes finales de producción no lo incluyen.

Repite el escaneo cuando quieras comparar la calidad del código. SonarQube Community Build local ofrece análisis de la rama principal; el workflow remoto mantiene sus puertas de lint, tipos, pruebas, build, integración y auditoría, sin intentar conectarse a la instancia local.

## Parada y datos

```sh
docker compose --env-file .env.sonar.local -f compose.sonarqube.local.yaml down
```

Esto detiene los contenedores y conserva los volúmenes. Para borrar intencionalmente el histórico local y la base de datos, usa `down --volumes`; no lo ejecutes durante una parada normal, y ten en cuenta que afecta a todos los worktrees.

### Arrancar y parar por escaneo

Cuando el equipo tenga poca memoria, mantén SonarQube parado entre análisis:

1. Arranca solo la base de datos y luego el servidor, sin usar `compose up` completo:

   ```sh
   docker start desarrolloseguro-sonar-development-security-sonar-database-1
   docker start desarrolloseguro-sonar-development-security-sonarqube-1
   ```

2. Espera a que `http://localhost:9000/api/system/status` responda `"status":"UP"` (sin credenciales) antes de escanear.
3. Ejecuta los escaneos seguidos, uno cada vez, con `bash scripts/run-sonarqube-scan.sh`.
4. Al terminar, también si falla, para ambos contenedores:

   ```sh
   docker stop desarrolloseguro-sonar-development-security-sonarqube-1 desarrolloseguro-sonar-development-security-sonar-database-1
   ```

Usa siempre `docker stop`, nunca `docker rm`, y no toques los volúmenes ni los contenedores `grumphya-*`.
