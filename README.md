# Desarrollo Seguro

Guía de puesta en marcha para desarrolladoras y desarrolladores. Sigue los pasos en orden en una máquina nueva.

## Qué es

- Desarrollo Seguro es una iniciativa abierta de software ético con páginas públicas de presentación, metodología, privacidad y verificación de sellos.
- Incluye un analizador público de sitios web que observa controles técnicos visibles: legalidad, privacidad, seguridad y rendimiento.
- Los resultados se presentan como informes con su evidencia y sus límites.
- El portal está en `/app/` (versión 1) y `/app/v2/` (versión 2, en desarrollo).
- No es una certificación ni sustituye una auditoría profesional.

## Estructura del monorepo

| Ruta | Qué contiene |
| --- | --- |
| `apps/desarrollo-seguro/core` | Políticas y modelos compartidos por los demás paquetes. Sin dependencias de runtime. |
| `apps/desarrollo-seguro/persistence` | Migraciones SQL (`migrations/`), aprovisionamiento de la base, lectura y escritura de PostgreSQL y los schedulers de retención y certificación. |
| `apps/desarrollo-seguro/api` | API NestJS con los endpoints públicos de análisis, informes, historial y sellos. |
| `apps/desarrollo-seguro/web` | Portal React y Vite (`/app/`, `/app/v2/`) y compilación de las páginas estáticas. |
| `apps/desarrollo-seguro/worker` | Procesa la cola de análisis: coordina los contenedores de ejecución, el navegador y los procesos auxiliares. |
| `desarrollo-seguro/` | Páginas estáticas públicas (HTML y SCSS). |
| `doc/` | Documentación para personas: uso, desarrollo y operación. |
| `agentic-guidelines/` | Especificaciones y reglas para agentes de IA. Las personas también pueden consultarlas. |
| `scripts/` | Gates de calidad, hooks, laboratorios Docker, SonarQube y utilidades de CI. |
| `docker/` | Configuración de imágenes auxiliares (PostgreSQL, Caddy, nginx). |

Antes de contribuir lee [`AGENTS.md`](AGENTS.md), que contiene las normas de trabajo del proyecto.

## 1. Requisitos previos (macOS)

macOS es el sistema principal de desarrollo. Para Windows 11 la vía recomendada es WSL 2 con Ubuntu 24.04: ver la sección [1.1 Windows 11 (WSL 2)](#11-windows-11-wsl-2). CI corre en Ubuntu 24.04.

| Herramienta | Versión | Notas |
| --- | --- | --- |
| Visual Studio Code | La actual | Editor. El repositorio no incluye `.vscode/extensions.json`, así que no hay extensiones recomendadas. |
| Homebrew | La actual | Instala Git y, si quieres, nvm. |
| Git | La del sistema o la de Homebrew | Necesario para clonar y para los hooks. |
| Node.js | **26.13.1** exacta | Fijada en `.nvmrc` y `.node-version`. `package.json` exige `^26.13.0`. |
| pnpm | **12.10.0** exacta | Fijada en el campo `packageManager` de `package.json`. |
| Docker Desktop | Con Docker Compose | Ver «Qué usa el proyecto de Docker» más abajo. |

**No instales Java.** SonarQube y su escáner se ejecutan dentro de Docker; la imagen de desarrollo ya incluye Java 21.

### Qué usa el proyecto de Docker

- Imagen de desarrollo `desarrolloseguro-dev:local` (target `development` del `Dockerfile`): comprobaciones de Linux, prueba del sandbox y escaneo de SonarQube.
- PostgreSQL de pruebas, con la imagen `pgvector/pgvector:0.8.7-pg19-trixie` (la misma que usa CI).
- SonarQube Community local (`compose.sonarqube.local.yaml`).
- Laboratorios de Lighthouse y de rutas completas (`scripts/run-development-security-public-audit-lab-01.sh` y `-04.sh`).
- El stack de producción (`compose.production.yaml`) no se usa para desarrollar. Ver [producción](doc/production.md).

### Instalar Node.js 26.13.1 con nvm

El repositorio no fija cómo instalar nvm. Instálalo según su documentación oficial y después:

```sh
cd desarrolloseguro
nvm install   # lee .nvmrc: instala 26.13.1
nvm use       # activa la versión de .nvmrc
node --version  # debe mostrar v26.13.1
```

### Instalar pnpm 12.10.0

```sh
npm install -g pnpm@12.10.0
pnpm --version  # debe mostrar 12.10.0
```

El repositorio no documenta el método de instalación de pnpm; esta es la forma estándar con npm.

## 1.1 Windows 11 (WSL 2)

Esta sección recoge solo lo que cambia respecto a macOS. Lo demás (Node.js, pnpm, hooks, pruebas, SonarQube, PostgreSQL) se sigue igual que en las secciones 1 a 11, pero con los comandos de la terminal de Linux de WSL.

**Por qué WSL 2.** El repositorio no admite desarrollo nativo en Windows:

- Los hooks `.husky/pre-commit` y `.husky/pre-push` son `sh`, y `scripts/hook-pnpm-environment.sh` se carga con `.`.
- `pnpm ci:verify`, `pnpm sandbox:check`, `pnpm audit:identity:provision` y 21 scripts `.sh` de `scripts/` son `bash`.
- Los laboratorios y el escaneo de SonarQube montan rutas POSIX en contenedores Docker.

CI corre en Ubuntu 24.04, así que el trabajo se hace dentro de una distribución Ubuntu 24.04 de WSL 2.

Documentación oficial: [Instalar WSL](https://learn.microsoft.com/en-us/windows/wsl/install), [Docker Desktop con WSL 2](https://docs.docker.com/desktop/features/wsl/) y [VS Code con WSL](https://code.visualstudio.com/docs/remote/wsl).

### Requisitos previos (Windows)

| Herramienta | Notas |
| --- | --- |
| Windows 11 | Con WSL 2 disponible. |
| Visual Studio Code | Instalado en Windows, con la opción «Add to PATH». Es lo único que hay que tener instalado antes de empezar. |
| WSL 2 con Ubuntu 24.04 | Se instala en el paso 1. |
| Docker Desktop | Con backend WSL 2, se instala en el paso 3. |

### Pasos

1. **Instala WSL 2 con Ubuntu 24.04.** Abre PowerShell como administrador y ejecuta:

   ```powershell
   wsl --install -d Ubuntu-24.04
   ```

   Reinicia el equipo si el instalador lo pide. Al primer arranque de Ubuntu crea tu usuario y contraseña de Linux. Comprueba desde PowerShell que la distribución usa WSL 2:

   ```powershell
   wsl --list --verbose   # la columna VERSION debe mostrar 2
   ```

   Si no aparece 2: `wsl --set-version Ubuntu-24.04 2`. El nombre exacto `Ubuntu-24.04` en `wsl --list --online` está pendiente de verificar en Windows.

2. **Actualiza WSL** desde PowerShell con `wsl --update`. Pendiente de verificar en Windows: la página de instalación consultada solo documenta la variante `wsl.exe --update --pre-release`.

3. **Instala Docker Desktop con backend WSL 2.** Tras arrancarlo:

   - En **Settings > General**, deja activado **Use WSL 2 based engine**.
   - En **Settings > Resources > WSL Integration**, activa tu distribución `Ubuntu-24.04` y pulsa **Apply**.

   Según la documentación de Docker, WSL debe ser 2.1.5 o superior y no puede haber un Docker Engine instalado dentro de la distribución (si lo hay, desinstálalo antes). Desde Ubuntu comprueba:

   ```sh
   docker version
   docker compose version
   ```

   Si no aparece la pestaña **WSL Integration**, Docker está en modo de contenedores Windows: elige **Switch to Linux containers** desde el menú de Docker.

4. **Instala la extensión «WSL» en VS Code** (`ms-vscode-remote.remote-wsl`, nombre «WSL» o «Remote - WSL») desde el marketplace de VS Code en Windows.

5. **Clona el repositorio dentro del sistema de archivos de WSL**, no en `/mnt/c`. Abre la terminal de Ubuntu:

   ```sh
   cd ~
   git clone <URL-del-repositorio> desarrolloseguro
   cd desarrolloseguro
   code .
   ```

   `code .` abre VS Code conectado a WSL. La primera vez instala sus componentes dentro de la distribución. Motivo: `/mnt/c` monta archivos de Windows y, con los metadatos desactivados (valor por defecto de WSL), los permisos de Linux no se conservan. Los hooks de Git y los scripts dependen de esos permisos. Pendiente de verificar en Windows: el impacto exacto en rendimiento y en los permisos de `.husky/` y `scripts/` dentro de `/mnt/c`.

6. **Git y finales de línea.** Usa el Git de Ubuntu (`sudo apt install git`; pendiente de verificar en Windows). El repositorio no tiene `.gitattributes` ni `.editorconfig`, y los ficheros del índice están guardados con finales LF (`git ls-files --eol` muestra `i/lf`). Por eso no configures `core.autocrlf=true` ni uses el Git de Windows sobre este clon: convertir a CRLF rompe los scripts `sh` y `bash`. Comprueba que no hay conversión:

   ```sh
   git config --get core.autocrlf   # no debe devolver nada o debe ser input
   ```

7. **Node.js y pnpm dentro de WSL.** Instala nvm para Linux siguiendo su documentación oficial y usa las mismas versiones que en macOS. No uses el Node de Windows para este repositorio:

   ```sh
   cd ~/desarrolloseguro
   nvm install   # lee .nvmrc: 26.13.1
   nvm use
   npm install -g pnpm@12.10.0
   ```

8. **Dependencias, Chromium y comprobación.** Sigue la sección 2 tal cual, en la terminal de WSL:

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @desarrolloseguro/web exec playwright install chromium
   pnpm --filter @desarrolloseguro/worker exec playwright install chromium
   node scripts/check-hooks-path.mjs
   ```

   El repositorio no documenta dependencias del sistema para Chromium en Ubuntu. Si Chromium no arranca por librerías que faltan, la opción `--with-deps` de Playwright podría instalarlas. No está verificada en esta sesión ni en el repositorio. Pendiente de verificar en Windows.

9. **Claves SSH para GitHub dentro de WSL.** Crea las claves en `~/.ssh` de Ubuntu y no reutilices las de Windows. Pendiente de verificar en Windows: la configuración concreta con `ssh-keygen` y la clave pública en GitHub. Para los pushes largos, usa la misma variable del apartado «Hooks de Git»:

   ```sh
   GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=200 -o TCPKeepAlive=yes" git push
   ```

10. **Acceso desde el navegador de Windows.** WSL 2 reenvía `localhost` a Windows por defecto (`localhostForwarding=true`, documentación de WSL), así que `http://localhost:<puerto-de-vite>/app/` debe abrirse en el navegador de Windows mientras `pnpm dev` corre en Ubuntu. Pendiente de verificar en Windows con `pnpm dev` real.

11. **Memoria de WSL.** Crea `%UserProfile%\.wslconfig` en Windows con:

    ```ini
    [wsl2]
    memory=4GB
    ```

    Después ejecuta `wsl --shutdown` en PowerShell y vuelve a abrir Ubuntu. Los 4 GB son la recomendación que cita este README para SonarQube. Pendiente de verificar en Windows si basta para el flujo completo (Docker, SonarQube y pruebas a la vez).

### Problemas típicos en WSL

| Síntoma | Causa y solución |
| --- | --- |
| `Permission denied` al ejecutar hooks o scripts, o `sh: 1: …: not found` | El clon está en `/mnt/c` o tiene finales CRLF. Vuelve a clonar dentro de `~` (paso 5) y revisa el paso 6. Pendiente de verificar en Windows: el mensaje exacto. |
| `docker` no responde en Ubuntu | Docker Desktop no está arrancado o la distribución no está en **WSL Integration** (paso 3). |
| Montajes de Docker rechazados desde `/home` | La documentación de Docker indica que con Docker VMM solo se admiten montajes desde unidades de Windows (`/mnt/c`). Pendiente de verificar en Windows con los laboratorios y `scripts/run-sonarqube-scan.sh`. |
| SonarQube no alcanza `host.docker.internal:9000` | Pendiente de verificar en Windows. El escaneo usa esa dirección desde el contenedor (`scripts/run-sonarqube-scan.sh`). |
| `core.hooksPath` no vale `.husky` | Ejecuta `git config core.hooksPath .husky` en el clon de WSL. |
| `wsl --list --verbose` muestra VERSION 1 | `wsl --set-version Ubuntu-24.04 2`. |
| Puerto ocupado | Cambia `DS_API_PORT` o deja que Vite use otro. Para e2e, quita `DS_E2E_PORT`. Un proceso de Windows puede ocupar el mismo puerto: pendiente de verificar en Windows. |
| Lighthouse en Docker no arranca | Pendiente de verificar en Windows. El comando del apartado 6 es el mismo que en macOS. |

## 2. Clonar e instalar dependencias

```sh
git clone <URL-del-repositorio> desarrolloseguro
cd desarrolloseguro
pnpm install --frozen-lockfile
```

- `--frozen-lockfile` instala exactamente lo que dice `pnpm-lock.yaml` y no lo modifica. Es lo que usa CI.
- `pnpm install` ejecuta el script `prepare`, que configura `core.hooksPath` a `.husky`. Con eso se activan los hooks de Git.
- Esto es lo que hace una máquina nueva. Los worktrees de agentes siguen otro procedimiento: ver [`git-hooks.md`](agentic-guidelines/desarrollo-seguro/git-hooks.md), reglas P7 a P10.

### Instalar Chromium de Playwright

Las pruebas de navegador y del worker usan Chromium. Instálalo una vez por máquina:

```sh
pnpm --filter @desarrolloseguro/web exec playwright install chromium
pnpm --filter @desarrolloseguro/worker exec playwright install chromium
```

### Comprobar la instalación

```sh
node scripts/check-hooks-path.mjs   # core.hooksPath debe ser exactamente ".husky"
pnpm lint
pnpm typecheck
```

Si `check-hooks-path.mjs` falla, corrige la configuración con `git config core.hooksPath .husky`.

### Hooks de Git

Los hooks están en `.husky/` y llaman a scripts de `scripts/`.

- **pre-commit** (`scripts/run-pre-commit-quality.mjs`) elige el alcance según los ficheros del commit:
  - Solo documentación (`doc/`, `agentic-guidelines/`, `*.md`): no ejecuta nada de paquetes.
  - Ficheros de un paquete de `apps/desarrollo-seguro/`: lint, typecheck, test y build de ese paquete y de los que dependen de él.
  - Cualquier otro fichero (scripts, Dockerfile, lockfile, workflows, hooks): `pnpm quality:check` completo.
- **pre-push** (`.husky/pre-push`): ejecuta siempre `pnpm migrations:check`. Ejecuta `pnpm quality:check` completo salvo que cada rama que empujas tenga un «sello de gate» válido.
- **Sello de gate**: cuando un commit pasa el gate completo en pre-commit, se guarda un sello en `.git/ds-gate-stamps/` (fuera del árbol de trabajo). Vale para ese árbol exacto y caduca a los 7 días. `--no-verify` no escribe sello y obliga al gate completo en el push.
- **Los hooks no instalan dependencias.** Si `node_modules` no coincide con el lockfile, el hook falla con el aviso `Run "pnpm install"`. Ejecuta `pnpm install --frozen-lockfile` en tu checkout y repite el commit o el push.
- **Semáforo de suites pesadas**: como máximo 3 suites pesadas a la vez en toda la máquina (carpeta `~/Library/Caches/ds-heavy-gate`). Si todas las plazas están ocupadas, el hook espera. Variables opcionales: `DS_HEAVY_GATE_SLOTS`, `DS_HEAVY_GATE_TIMEOUT_MS` (por defecto 45 min) y `DS_HEAVY_GATE_DISABLED=1` para saltarlo de forma explícita.
- **Pushes largos por SSH**: si un push tarda mucho y se corta, puedes mantener viva la conexión con:

  ```sh
  GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=200 -o TCPKeepAlive=yes" git push
  ```

  Esta práctica la usa el equipo; no está documentada en el repositorio.

Detalles completos: [`git-hooks.md`](agentic-guidelines/desarrollo-seguro/git-hooks.md) y [desarrollo local](doc/development.md).

## 3. Configuración y variables de entorno

El repositorio **no incluye un `.env.example` para desarrollo**. Los paquetes leen las variables directamente de `process.env`; no cargan ficheros `.env` automáticamente. Expórtalas en tu terminal o en tu perfil de shell.

Nunca subas valores reales a Git. `.env`, `.env.*`, `.secrets/` y `*.local` están en `.gitignore`.

### Variables para desarrollo y pruebas

| Variable | Obligatoria | Significado |
| --- | --- | --- |
| `DS_DATABASE_URL` | Sí, para `pnpm dev` | URL `postgresql://…` de la base que usa la API. Sin ella la API no arranca. Debe apuntar a la base de prueba aislada del paso 5. |
| `DS_API_PORT` | No | Puerto de la API. Por defecto `3001`. |
| `DEVELOPMENT_SECURITY_API_PROXY_TARGET` | No | Destino del proxy de Vite hacia la API. Por defecto `http://127.0.0.1:3001`. |
| `DS_TEST_POSTGRES_ISOLATED` | Sí, para pruebas PostgreSQL | Debe valer `1`. Confirma que el cluster es desechable. |
| `DS_TEST_DATABASE_URL` | Sí, para pruebas PostgreSQL | URL de administración de un PostgreSQL local. Solo loopback (`127.0.0.1`, `localhost` o `::1`), sin query ni fragmento, y con base que empiece por `development_security_test_`. |
| `DS_E2E_PORT` | No | Fuerza el puerto de los tests e2e de web. Si no se define, Playwright elige uno libre. CI usa `4173`. |
| `DS_PUBLIC_AUDIT_V2_*` | No | Banderas de la versión 2 del motor. Están desactivadas por defecto (`false`). Lista y efectos: [operación y privacidad del motor V2](doc/public-audit-v2-operations-and-privacy.md). |
| `DS_HEAVY_GATE_*` | No | Control del semáforo de los hooks (ver «Hooks de Git»). |

### Credenciales sintéticas de prueba

- `pnpm ci:verify postgres` crea roles y esquemas de prueba con contraseñas sintéticas que el propio script define. No tienes que generarlas.
- La contraseña de la base de administración (`DS_TEST_DATABASE_URL`) la eliges tú para tu contenedor local. No la reutilices de ningún otro entorno.
- No hay generador de claves documentado para desarrollo local.

### Variables de SonarQube (`.env.sonar.local`)

Este fichero lo lee solo el stack de SonarQube y el script de escaneo. Plantilla: `.env.sonar.local.example`.

| Variable | Significado |
| --- | --- |
| `SONAR_DB_PASSWORD` | Contraseña aleatoria de la base de SonarQube. Obligatoria para `compose`. |
| `SONAR_ADMIN_PASSWORD` | Contraseña del administrador de SonarQube, que cambias en el primer arranque. |
| `SONAR_TOKEN` | Token de análisis limitado al proyecto `desarrollo-seguro`. |

Detalles en la sección 8.

### Secretos del stack de producción

`.secrets/` y `DEVELOPMENT_SECURITY_SECRETS_DIR` son solo para el stack `compose.production.yaml`, no para desarrollar. Ver [credenciales](doc/credentials.md).

## 4. Base de datos PostgreSQL y migraciones

### Migraciones

- Las migraciones SQL están en `apps/desarrollo-seguro/persistence/migrations/` y su registro en `apps/desarrollo-seguro/persistence/src/run-migrations.ts`.
- `pnpm migrations:check` comprueba que ambas listas coinciden. Hoy registra 95 migraciones.
- `provision-database` crea los roles `ds_read`, `ds_migrator`, `ds_api`, `ds_worker` y la base, y aplica las migraciones.

### Instancia de PostgreSQL aislada

Lo que sigue crea una instancia **desechable**. Las pruebas crean y borran bases y roles, así que no la apuntes nunca a datos compartidos.

1. Arranca un PostgreSQL local con la misma imagen que CI. Sustituye `<contraseña-local>` por una tuya:

   ```sh
   docker run --name ds-postgres-test --rm -d \
     -p 127.0.0.1:5432:5432 \
     -e POSTGRES_DB=development_security_test_admin \
     -e POSTGRES_USER=postgres \
     -e POSTGRES_PASSWORD='<contraseña-local>' \
     pgvector/pgvector:0.8.7-pg19-trixie
   ```

2. Exporta las variables de prueba:

   ```sh
   export DS_TEST_POSTGRES_ISOLATED=1
   export DS_TEST_DATABASE_URL='postgresql://postgres:<contraseña-local>@127.0.0.1:5432/development_security_test_admin'
   ```

3. Ejecuta la verificación completa de PostgreSQL:

   ```sh
   pnpm ci:verify postgres
   ```

   Este comando valida primero las variables y después ejecuta el aprovisionamiento, el catálogo, el store y el worker en el mismo cluster. El detalle está en [`postgres-ci-suite-orchestration.md`](agentic-guidelines/desarrollo-seguro/postgres-ci-suite-orchestration.md).

4. Al terminar, para el contenedor y borra su volumen:

   ```sh
   docker rm --force --volumes ds-postgres-test
   ```

Para `pnpm dev` necesitas además una base con el esquema aplicado. Para eso:

1. Compila el paquete de persistencia: `pnpm --filter @desarrolloseguro/persistence build`.
2. Ejecuta `node apps/desarrollo-seguro/persistence/dist/provision-database.js` con las variables `DS_PROVISION_ADMIN_URL` (la URL de administración del paso 2), `DS_DATABASE_NAME`, `DS_MIGRATOR_PASSWORD`, `DS_API_PASSWORD` y `DS_WORKER_PASSWORD`. El nombre de base debe empezar por `development_security_test_` (por defecto `development_security_test_local`), y el aprovisionamiento exige el mismo tipo de cluster aislado. Crea los roles, la base y aplica las migraciones.

`run-postgres-integration.mjs` muestra un uso real de estas mismas variables.

## 5. Ejecutar en desarrollo

Con dependencias instaladas y la base lista:

```sh
export DS_DATABASE_URL='postgresql://ds_api:<contraseña>@127.0.0.1:5432/development_security_test_local'
pnpm dev
```

`pnpm dev` arranca en paralelo dos procesos:

- **API** (`@desarrolloseguro/api`): `tsx watch src/main.ts`, en `0.0.0.0:3001`. Comprobación: `http://127.0.0.1:3001/api/desarrollo-seguro/v1/health`.
- **Web** (`@desarrolloseguro/web`): Vite con `--host 0.0.0.0`. El repositorio no fija el puerto; Vite muestra la URL al arrancar (por defecto `5173`).

Después abre en el navegador:

- `http://localhost:<puerto-de-vite>/app/` (portal, versión 1).
- `http://localhost:<puerto-de-vite>/app/v2/` (portal, versión 2).

Notas:

- Tanto Vite como la API escuchan en todas las interfaces de la red local. En una red no confiable, para los procesos o arranca con otro host.
- El worker, el coordinador de runtime y los demás procesos de `dist/` (`start`, `start:coordinator`, `start:processor-auditor`) necesitan secretos y sockets. No forman parte de `pnpm dev`. Ver [desarrollo local](doc/development.md) y [producción](doc/production.md).
- Las páginas estáticas de `/desarrollo-seguro/` no las sirve `pnpm dev`. `pnpm --filter @desarrolloseguro/web build` las genera en `apps/desarrollo-seguro/web/dist/`.

### Laboratorios con Docker

- `scripts/run-development-security-public-audit-lab-01.sh`: verifica migraciones y arranque de la API con contenedores efímeros.
- `scripts/run-development-security-public-audit-lab-04.sh`: recorre navegador, API, worker, runtime, PostgreSQL e informe. Necesita las imágenes de producción construidas localmente. La cabecera de `scripts/build-production-images.sh` indica cómo (requiere `IMAGE_REVISION`) y el orden de los argumentos.
- Los laboratorios crean recursos con la etiqueta `com.desarrolloseguro.ephemeral=<id>`. Al terminar, bórralos por esa etiqueta. No ejecutes `docker system prune` ni `docker volume prune`: eliminan recursos de otros proyectos.

## 6. Pruebas y calidad

Todos los comandos son scripts de `package.json`.

| Comando | Qué hace |
| --- | --- |
| `pnpm lint` | ESLint en todos los paquetes con `--max-warnings=0`. |
| `pnpm typecheck` | TypeScript en todos los paquetes. |
| `pnpm test` | Pruebas unitarias de todos los paquetes, en serie. |
| `pnpm --filter @desarrolloseguro/<paquete> test` | Pruebas de un paquete: `core`, `persistence`, `api`, `web` o `worker`. |
| `pnpm test:coverage` | Compila y genera cobertura LCOV en cada paquete (la usa SonarQube). |
| `pnpm build` | Compila todos los paquetes. |
| `pnpm quality:check` | `lint` + `typecheck` + `test` + `build`. Es el gate completo. |
| `pnpm test:e2e` | Playwright del portal web (Chromium). Requiere el paso de Chromium de la sección 2. |
| `pnpm ci:verify <modo>` | Ejecuta un job de CI en local: `static`, `tests-platform`, `tests-worker`, `build`, `sandbox`, `postgres`, `audit` o `quality` (todos). |
| `pnpm test:postgres` | Pruebas de integración PostgreSQL. Usa `pnpm ci:verify postgres`, que valida antes el entorno. |
| `pnpm sandbox:check` | Prueba del sandbox del executor. Requiere Docker. |
| `pnpm migrations:check` | Comprueba el registro de migraciones. |
| `pnpm audit:preflight` | Comprueba la configuración de la auditoría privada (desactivada en desarrollo). |

### Lighthouse

- Umbral obligatorio: **Rendimiento, Accesibilidad y Buenas prácticas en al menos 96**, en escritorio y en móvil. Un resultado menor bloquea el push.
- SEO se registra como informativo mientras `/app/` conserve `noindex`.
- `pnpm test:lighthouse` ejecuta `scripts/lighthouse-lab.mjs`; CI lo lanza en Ubuntu.
- Para repetir el gate en local, sin red, usa Docker:

  ```sh
  docker build --target development-security-lighthouse -t desarrolloseguro-lighthouse:local .
  docker run --rm --network none desarrolloseguro-lighthouse:local
  docker image rm desarrolloseguro-lighthouse:local
  ```

- Detalle: [`lighthouse-laboratory.md`](agentic-guidelines/desarrollo-seguro/lighthouse-laboratory.md).

### Plan de pruebas

Las áreas y sus comprobaciones están en [`test-plan.md`](agentic-guidelines/desarrollo-seguro/test-plan.md). El enfoque de trabajo es [desarrollo guiado por pruebas](doc/test-driven-development.md).

Antes de hacer push, ejecuta en local los módulos que tocaste y, si cambias scripts, Dockerfile, lockfile o workflows, `pnpm quality:check` completo. El hook de push se encarga del resto.

## 7. Verificación de versiones del repositorio

Si algo de este README no coincide con el repositorio, gana el repositorio: `package.json`, `.nvmrc`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `compose*.yaml` y `scripts/`. Los documentos de `doc/` describen el estado actual con más detalle.

## 8. SonarQube local

SonarQube Community corre en tu Mac, en `127.0.0.1:9000`. Nunca sale de tu máquina. Detalle completo en [`sonarqube-local.md`](doc/sonarqube-local.md) y [`sonarqube-runner.md`](agentic-guidelines/desarrollo-seguro/sonarqube-runner.md).

1. Crea tu fichero local a partir de la plantilla y rellena los tres valores. No lo subas a Git:

   ```sh
   cp .env.sonar.local.example .env.sonar.local
   ```

2. Arranca el stack. Los contenedores usan el nombre de proyecto fijo `desarrolloseguro-sonar`, compartido por todos los worktrees:

   ```sh
   docker compose --env-file .env.sonar.local -f compose.sonarqube.local.yaml up -d
   ```

   Espera a que `http://127.0.0.1:9000/api/system/status` indique que está operativo. SonarSource recomienda al menos 4 GB de RAM para una instancia pequeña.

3. En el primer arranque, entra como `admin`, cambia la contraseña inicial y crea el proyecto con clave `desarrollo-seguro`. Genera un token de análisis limitado a ese proyecto y guárdalo en `SONAR_TOKEN` dentro de `.env.sonar.local`.

4. Escanea. Antes genera la cobertura:

   ```sh
   pnpm test:coverage
   bash scripts/run-sonarqube-scan.sh
   ```

   El script comprueba el token, la imagen `desarrolloseguro-dev:local` (la compila si falta), el estado de SonarQube y los LCOV. Ejecuta el escáner dentro de un contenedor efímero. Un resultado correcto muestra `QUALITY GATE STATUS: PASSED` y más de cero archivos indexados.

5. Para parar sin borrar datos:

   ```sh
   docker compose --env-file .env.sonar.local -f compose.sonarqube.local.yaml down
   ```

   `down --volumes` borra el histórico de análisis de **todos** los worktrees. No lo uses en una parada normal.

Notas: el proyecto tiene también `pnpm quality:sonar`, pero el procedimiento documentado para el día a día es `scripts/run-sonarqube-scan.sh`.

## 9. Flujo de trabajo

1. Trabaja en una rama nueva creada desde `origin/main`, con un nombre por tipo (`feat/`, `fix/`, `docs/`, `chore/`).
2. Haz commits pequeños y coherentes. La documentación de un cambio significativo va en el mismo commit que ese cambio. Los commits que solo contienen documentación no se usan, salvo planificación de una parte grande y nueva.
3. Publica la rama y abre un PR. Un PR agrupa un lote de 3 o 4 unidades coherentes.
4. El CI corre en cada PR, en cada push a `main` y a demanda. Workflow: `.github/workflows/ci.yml` («CI/CD Desarrollo Seguro»). Jobs:
   - Calidad en paralelo: estáticos y políticas, tests de plataforma, tests del worker, build y sandbox. Un job agregador («Quality gates») falla si alguno falla.
   - Navegador (Playwright y Lighthouse).
   - Integración PostgreSQL 19.
   - Construcción y escaneo de imágenes.
   - Auditoría de dependencias.
5. Fusiona el PR solo cuando CI esté verde sobre la base actual de `main`. Los mantenedores usan `scripts/ds-safe-merge.sh N` y después `scripts/ds-sync-main.sh`. Detalle en [`git-hooks.md`](agentic-guidelines/desarrollo-seguro/git-hooks.md).
6. Tu copia local de `main` debe estar limpia y alineada con `origin/main`. No hagas commits en `main`.

### Despliegue

El despliegue lo hace el equipo: es un job del mismo workflow que solo se lanza a mano (`workflow_dispatch`) con la entrada `authorize_deploy` a `true`. No es parte de la puesta en marcha local. Ver [CI](doc/ci-cd.md).

## 10. Normas de contribución

Las normas completas están en [`AGENTS.md`](AGENTS.md). Resumen:

- **Hojas de estilo solo en SCSS (Sass).** No se escribe CSS plano.
- **Ninguna dependencia nueva sin autorización explícita** del desarrollador. Incluye librerías de procesamiento, interfaz y animación.
- **SOLID.** Divide responsabilidades en módulos pequeños, aunque sean breves.
- **Privacidad y seguridad.** No se guardan secretos, credenciales, cookies de usuario ni datos personales en Git, logs, imágenes ni documentación.
- **Especificar antes de implementar.** Una capacidad nueva se define en `agentic-guidelines/` antes de escribir código. Después se documenta para personas en `doc/`.
- **`/app/` y la auditoría privada.** No se tocan sin una decisión expresa del desarrollador.
- **Validación local antes de CI.** Reproduce en local los módulos afectados y el recorrido completo antes de hacer push.
- **Ideas aplazadas.** `wanna-bes.md` recoge mejoras que el desarrollador ha decidido no abordar ahora.

## 11. Solución de problemas

| Síntoma | Causa y solución |
| --- | --- |
| El hook dice `Run "pnpm install"` | `node_modules` no coincide con el lockfile. Ejecuta `pnpm install --frozen-lockfile` en tu checkout y repite el commit o el push. |
| `node --version` no muestra 26.13.1 | Tu shell no usa la versión de `.nvmrc`. Ejecuta `nvm use` en la carpeta del repositorio. |
| `pnpm --version` no muestra 12.10.0 | Instala la versión exacta con `npm install -g pnpm@12.10.0`. |
| `core.hooksPath` no vale `.husky` | Ejecuta `git config core.hooksPath .husky` en tu checkout. |
| `Executable doesn't exist at …/chromium_headless_shell-<n>` | Falta el navegador de Playwright. Ejecuta `apps/desarrollo-seguro/worker/node_modules/.bin/playwright install chromium-headless-shell` (no cambia el lockfile). |
| Error `listen EPERM` en pruebas HTTP de loopback | El proceso corre con un sandbox que no permite abrir puertos. Ejecuta las pruebas desde una terminal normal. |
| `pnpm dev` no arranca la API | Falta `DS_DATABASE_URL`, o la URL no es válida. Revisa la sección 3. El error es `invalid_development_security_database_configuration`. |
| Puerto ocupado (3001, Vite o 9000) | Cambia `DS_API_PORT` o deja que Vite use otro puerto. Para e2e, quita `DS_E2E_PORT` y Playwright elegirá uno libre. |
| `pnpm ci:verify postgres` rechaza la configuración | Comprueba `DS_TEST_POSTGRES_ISOLATED=1`, que la URL sea loopback, sin query ni fragmento, y que la base empiece por `development_security_test_`. |
| Docker no responde | Abre Docker Desktop y espera a que esté en marcha. Comprueba `docker version`. |
| Falta espacio en disco por Docker | Lista con `docker system df` y decide tú qué borrar. No uses `docker system prune` ni `docker volume prune`: el histórico de SonarQube local vive en volúmenes con nombres `desarrolloseguro-sonar_*`. |
| El escáner de SonarQube no encuentra el token | Revisa `SONAR_TOKEN` en `.env.sonar.local`. El script falla con un mensaje claro si falta. |
| Lighthouse da menos de 96 | Bloquea el push. Revisa el informe de `lighthouse-lab` y corrige la causa antes de volver a intentarlo. |

## 12. Licencia y aviso legal

El repositorio no contiene un fichero de licencia. **Pendiente de decisión del equipo.** Hasta entonces, el código no tiene una licencia de uso definida.

Desarrollo Seguro no es una certificación ni sustituye una auditoría profesional.
