# Contenedor del ejecutor de captura pública v1

## Alcance del incremento T08-H

Definir argumentos Docker exclusivos del ejecutor público. El constructor de
argumentos no se conecta aún al coordinador ni arranca un contenedor. La
decisión aprobada para el nuevo capturador público es una red `internal`
efímera por análisis, compartida solo por el capturador y su proxy. El proxy
tiene además una conexión a la red de egress controlada; el capturador no. Esto
no cambia la ejecución `--network none` ya existente en el runtime
privado/legacy.

## Contrato de ejecución

- El ejecutor se crea dentro de la red `internal` temporal del job, donde solo
  puede alcanzar el proxy público del mismo job. No se conecta a la red de
  egress, Internet, la red Docker por defecto ni a una red persistente. El
  proxy del job también se conecta a la red de egress configurada y es el único
  participante de ese job con salida de red. La autenticación/autorización del
  destino sigue aplicándose en el proxy por conexión y redirect.
- Docker recibe argumentos como elementos separados, nunca un comando
  concatenado desde valores de usuario. Nombre de contenedor, red e imagen se
  validan con el mismo `runId` UUID para impedir mezclar recursos de dos jobs;
  no se acepta hostname, URL, ruta o valor arbitrario desde el request del
  escáner.
- El runtime solo añade el label fijo `io.desarrolloseguro.runId=<runId>` y la
  variable fija `DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128`.
  El constructor no hereda variables del coordinator y el endpoint no es
  configurable por hostname o input de usuario.
- El entrypoint del contenedor se sobrescribe a `node` y el comando es la ruta
  fija `apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js`
  dentro de la imagen de navegador. La ruta no se acepta desde el request. La
  imagen nueva solo se podrá usar cuando CI/laboratorio confirme que contiene
  ese artefacto compilado.
- La imagen es de solo lectura y corre como UID/GID no privilegiado `1001:1001`,
  sin capabilities y con `no-new-privileges`. Se limitan procesos, memoria y
  CPU al mismo perfil inicial que el navegador aislado actual: 128 procesos,
  1024 MiB y 1 CPU.
- `--memory-swap` es igual a `--memory` para que el payload del navegador no
  pase a swap. `--log-driver none` impide retener salida del contenedor en los
  logs Docker; la salida terminal se captura por el canal attach del proceso
  padre y se valida como protocolo JSON acotado.
- No se monta volumen, socket, ruta del host, workspace ni caché persistente.
  `/tmp` y `/dev/shm` usan memoria efímera; el perfil Chromium se sitúa dentro
  de `/tmp`. El contenedor debe retirarse al finalizar/cancelar/fallar y su
  cleanup terminal se validará en el siguiente incremento de coordinación.
- No se amplía egress ni se ejecuta navegación antes de incorporar la política
  SSRF/reautorización por salto al broker. El constructor de argumentos por sí
  solo no habilita captura de producción.

## Aceptación TDD

1. Los argumentos públicos incluyen nombre, red interna e imagen fijados al
   mismo runId,
   `--read-only`, usuario 1001, capabilities vacías, `no-new-privileges`,
   límites de pids/memoria/CPU, `--memory-swap` igual a memoria,
   `--log-driver none`, entrypoint fijo, endpoint de proxy fijo, label de run y
   `/tmp` tmpfs con UID/GID correctos.
2. No incluyen `--mount`, `-v`, socket Docker, red egress, red `host`, mounts
   persistentes ni parámetros de volumen del flujo compartido.
3. Nombre, red e imagen malformados se rechazan antes de construir el array; se
   rechazan flags/inyección, espacios, rutas de host y referencias fuera de
   límites.
4. Pruebas existentes de los argumentos legacy y coordinator demuestran que
   sus arrays no cambian. El nuevo constructor permanece sin consumidores de
   producción hasta pasar el contrato de broker y la limpieza del runtime.

## Incremento siguiente T08-I

T08-I especificará e implementará, por separado del runtime privado/legacy, la
creación y destrucción del par de recursos por job, la conexión del proxy a
ambas redes y el enlace del capturador a la red `internal`. Añadirá un gate de
Docker/LAB que compruebe navegación sintética por proxy, fallo de egress directo
desde el capturador, rechazo SSRF, ausencia de puertos publicados y cleanup
terminal en éxito, fallo y cancelación. Los tests del constructor T08-H no se
presentan como prueba de aislamiento real.

T08-I reutilizará la red de egress controlada configurada para este runtime;
no crea una ruta libre, modifica la red privada/legacy ni cambia reglas de
certificación. Si no puede demostrar que el proxy es el único camino de salida,
la captura queda deshabilitada.
