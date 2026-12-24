# Retención de releases, imágenes y caché de build en el deploy

Estado: propuesta implementada en `scripts/development-security-retention.sh`, invocada desde
`scripts/deploy-development-security-analysis.sh`. Complementa
[`../docker-resource-lifecycle.md`](../docker-resource-lifecycle.md), que fija los selectores
positivos y la prohibición de `system prune`, `volume prune` y limpiezas globales.

## Aviso de crecimiento

Sin poda el disco de la VPS de Desarrollo Seguro se llena. Cifras reportadas por el desarrollador
(no verificadas desde este equipo): la caché de build de Docker ocupa unos 72 GB tras 2 meses,
hay 259 releases en `/opt/desarrollo-seguro/releases` (unos 28 MB) y se crean 5-6 al día, y el
disco está al 80 %. Al ritmo actual, sin retención automática, la VPS llega al límite en poco tiempo
y los builds y despliegues empiezan a fallar a mitad.

## Alcance

Solo recursos del proyecto Desarrollo Seguro. Nada de Grumphya ni de otros proyectos del host.

1. **Releases** (`/opt/desarrollo-seguro/releases/gha-<revisión>.<6 alfanuméricos>`).
2. **Tags de imágenes** de repositorios con nombre exacto de la lista (ver abajo).
3. **Caché de build de BuildKit**, con `docker builder prune --force --filter until=168h`.

## Caché de build compartida con Grumphya

La caché de build de Docker es un recurso compartido del daemon. La poda de la caché
(`builder prune`) puede eliminar capas de caché que usa también Grumphya. El filtro
`until=168h` solo elimina entradas sin uso en los últimos 7 días, pero no las distingue por
proyecto. Esto se acepta como efecto conocido: la caché es regenerable y su pérdida solo encarece
el siguiente build. Nada de Grumphya se borra por nombre ni por etiqueta.

## Activa, actual y rollback

El repositorio no contiene un enlace simbólico de release activa ni un mecanismo de rollback
explícito. El script de deploy del repo se ejecuta desde la release descomprimida, y el wrapper
root del host (`/usr/local/sbin/development-security-deploy-archive-root`, fuera del repo) la crea.
Por eso se protegen estas releases:

- **Actual**: el directorio desde el que corre el deploy (`$PWD`).
- **Activa**: las releases referenciadas por contenedores de compose del proyecto
  `desarrollo-seguro` (incluidos los parados), leyendo la etiqueta
  `com.docker.compose.project.working_dir`. Es la fuente que sí está en el repo y no depende del host.
- **Enlace de activa**: si existe `/opt/desarrollo-seguro/current`, su destino resuelto. El host
  puede o no usarlo; no está verificado desde el repo.
- **Rollback**: la release más reciente que no es actual ni activa.
- **Conservadas por antigüedad**: las 10 releases con `mtime` más reciente.

Las releases que no cumplen estos criterios se borran. El orden usa el `mtime` del directorio: el
deploy lo renueva al entrar en la release, así que refleja el último despliegue. Para releases
antiguas, `mtime` puede aproximarse a la fecha de extracción.

Un fichero, enlace o directorio que no cumpla el patrón `gha-<40 hex>.<6 alfanuméricos>` no se
toca. Un enlace simbólico nunca se sigue ni se borra.

## Tags de imágenes

Solo repositorios de la lista exacta: `desarrolloseguro-postgres`, `-api`, `-runtime`, `-worker`,
`-web`, `-executor`, `-egress-broker`, `-privacy-browser`, `-privacy-egress`. Un repositorio
con prefijo de registro o con sufijo no coincide.

Se borra un tag solo si cumple **todas** estas condiciones:

- el tag no es `local` ni `latest`;
- el tag no es la revisión de una release conservada;
- ningún contenedor (incluido parado) usa esa imagen por ID;
- la imagen tiene más de 30 días (`created`).

Se borra con `docker image rm -- <repo>:<tag>`, sin `-f`. Nunca `docker image prune`, ni `-a`.
Las imágenes sin tag (`<none>`) no se borran: no tienen nombre de proyecto verificable.

El tag `local` lo usa el propio deploy y se sobrescribe en cada build. Por eso las imágenes
antiguas suelen quedar sin tag y la retención no las cubre; esa limitación se documenta.

## Punto del deploy

La poda corre **al inicio** del deploy, tras validar `AUDIT_ALLOWED_NETWORKS` y el usuario root,
y **antes** de cualquier build, `compose config` o `up`. Motivos:

- la poda libera espacio para el propio build;
- si el umbral falla, el deploy aborta antes de tocar contenedores: no queda a medias;
- las releases activa y de rollback siguen intactas, así que el despliegue anterior sigue siendo
  reversible.

## Umbrales y códigos de salida

- Umbral: el script sale con código **3** solo si hay **al menos una medida válida** por debajo del
  **10 %** tras la poda, y el deploy falla. El libre se mide en el sistema de ficheros de
  `/opt/desarrollo-seguro` y en el de `DockerRootDir`; si las dos son válidas se usa la peor.
- Medida imposible: si una de las dos no se puede tomar (`docker info` falla, o `df` no da datos),
  el script emite `development_security_retention_warning disk_unmeasured target=<…>` y usa la otra.
  Si no hay ninguna medida, avisa `disk_unmeasured_no_threshold` y **no aborta** (código 0): no hay
  base para afirmar que el disco está lleno.
- Errores de poda que no son umbral (un `rm` o `image rm` que falla, `docker builder prune` que
  falla): se registran como `development_security_retention_warning` y el deploy continúa.
- Un fallo al inventariar contenedores (`docker ps`/`inspect`) impide borrar releases y tags:
  no se puede saber qué está en uso. La caché sí se poda, porque no depende de ese inventario.
- Código **2**: argumentos o rutas rechazados. No se borra nada; el deploy avisa y continúa.
- Código **1**: error inesperado; el deploy avisa y continúa.

## Modo simulación

`--mode dry-run` registra lo que borraría, sin borrar releases, sin `image rm` y sin `builder prune`.
El deploy usa `--mode apply` fijo. La simulación se ejecuta a mano para inspección.

## Guardas

- `--releases-root` debe ser una ruta absoluta sin `..`, cuyo nombre sea `releases` y que sea un
  directorio real (no un enlace).
- `--current` debe ser un hijo directo de `--releases-root` que cumpla el patrón.
- Antes de cada borrado: el candidato se revalida como directorio no enlace, con ruta resuelta
  dentro de `--releases-root`, y la variable de ruta no puede estar vacía (`${dir:?}`).
- Los nombres de imagen y tag se comparan exactos, nunca por subcadena.

## Log

Cada ejecución registra en la salida del deploy: disco antes y después (`free_pct` de cada
medida), releases conservadas y borradas, tags borrados y conservados por motivo, y el resultado
de `builder prune`. Las líneas empiezan por `development_security_retention`.

## Verificación

Tests en `scripts/development-security-retention.spec.mjs` (`node:test`). Usan un directorio de
releases **sintético** y **docker simulado** (un `docker` y un `df` falsos en el `PATH` del test).
Ningún test ejecuta `docker` real ni borra recursos del host. El test estático comprueba que el
deploy invoca la retención antes del primer `docker build`, con `--mode apply` y el umbral como
fallo.

## Pendiente o no verificado

- Comportamiento del wrapper root del host y del posible enlace `/opt/desarrollo-seguro/current`:
  no está en el repo y no se ha podido inspeccionar.
- Tags antiguos reales del host: no se han inspeccionado. La regla se aplica por nombre exacto y
  antigüedad, sin asumir qué tags existen.
- Cifras de disco y releases: las reporta el desarrollador. No se han medido en la VPS desde este
  equipo.
