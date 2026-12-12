# LAB V2: Chromium HTTPS y proxy aislados

## Objetivo y alcance

Demostrar en Docker local, antes de conectar cualquier runtime al producto, que
Chromium real de Playwright navega por un proxy restringido hasta un fixture
HTTPS sintético, sigue una redirección y valida TLS usando un CA efímero
importado en NSS. El mismo recorrido demuestra que Chromium no tiene egress
directo y que sin ese CA la conexión TLS falla.

Este smoke no usa el opener, bridge ni entrypoint de producto V2, no genera
hechos ni informes y no prueba la auditoría privada. No modifica ni amplía LAB
V1 (`lab04-docker-capture-session-opener.md` o
`run-public-audit-capture-network-lab.sh`). Su éxito demuestra solo Chromium,
NSS, TLS, redirección, proxy, aislamiento y cleanup; no autoriza wiring de
producción.

## Topología de una ejecución

La ejecución usa un UUID aleatorio y únicamente estos recursos efímeros:

1. **Fixture HTTPS:** servidor sintético con `/redirect` (302 a `/final`) y
   `/final` (200 con respuesta fija). Recibe solo la clave privada y el
   certificado hoja; no recibe el CA privado. El host es
   `scan-${RUN_ID}.example.net`.
2. **Proxy LAB:** conectado a la red `internal` del navegador y a una segunda
   red `internal` del fixture. Resuelve solo el hostname sintético al fixture,
   admite solo HTTPS al puerto fixture fijado y rechaza cualquier otro host,
   esquema o puerto. No tiene ruta de egress a Internet.
3. **Chromium LAB:** se conecta únicamente a la red interna de navegador y
   configura exclusivamente el alias fijo del proxy. No comparte la red del
   fixture. No tiene egress directo, puertos publicados, mounts del workspace,
   volúmenes persistentes ni socket Docker.
4. **Red centinela:** preexistente a la limpieza del run y sin sus etiquetas;
   debe sobrevivir a la eliminación de los recursos LAB. Solo el runner la
   elimina después de confirmar que sobrevivió.

Antes de ejecutar los escenarios, Chromium hace una sonda TCP acotada al alias
fijo del proxy. Envía un único CONNECT al hostname sintético y puerto 8443
permitidos, reintenta como máximo 8 segundos y exige `200 Connection
Established`. La sonda no envía HTTP/TLS ni datos de usuario; solo entonces
emite `proxy_ready` y `fixture_ready`. No crea una ruta de egress adicional.
Si el proxy o el fixture no responden, informa `proxy_unavailable` y/o
`fixture_unavailable` en el informe sintético, omite navegación Chromium y
conserva cleanup completo; no usa logs Docker brutos para el diagnóstico.
El runner lee la salida JSONL saneada del browser antes de evaluar su exit code,
para conservar diagnósticos de etapa cuando el proceso termina con error. El
browser clasifica únicamente fallos conocidos como `playwright_bundle_invalid`,
`nss_import_failed`, `browser_launch_failed` o `browser_context_failed`; nunca
incluye mensajes, stderr, stack, rutas ni URLs. Un fallo sin clasificación
permanece como `capture_failed`.
La excepción de `chromium.launch` se clasifica solo en memoria mediante patrones
allowlisted: sandbox/user namespace no disponible, ejecutable ausente,
permisos de perfil/filesystem, librería compartida ausente, agotamiento de
recursos, fallo de arranque del proceso Chromium, o desconocido. Solo se emite
el código de clase; no se conserva ni muestra el texto del error, comando,
ruta o stack. La clasificación nunca cambia flags de sandbox ni límites de
recursos. Para reducir la clase se pueden consultar en memoria `error.name`,
`error.code` y patrones conocidos del mensaje; estos campos nunca se escriben
en logs ni en el diagnóstico.
Para el diagnóstico de LAB se permite únicamente una proyección cerrada:
clase de `name` (`Error`, `TypeError`, `TimeoutError`, `RangeError`, `Other`),
clase de `code` (enum de códigos Node conocidos, `Other`, `none`) y booleanos
para firmas de sandbox, namespace, failed launch, browser closed, executable,
permission, shared library, resource y DevToolsActivePort. No se serializa el
mensaje, stack, argv ni valores de campos.

Las redes y contenedores llevan UUID y rol exactos. La imagen V2 construida para
el smoke también lleva esas etiquetas; la imagen base fijada es compartida y
nunca se elimina en cleanup. El browser y el proxy usan UID no privilegiado,
`cap-drop ALL`, `no-new-privileges`, filesystem de solo lectura, límites de
recursos y tmpfs acotado. No se publican puertos host ni se usan redes
`host`/default. El browser no recibe el Docker socket. La clave CA, clave hoja
y certificado se generan dentro de un directorio temporal con permisos
restrictivos; la clave hoja se monta de solo lectura solo en el fixture.
Ninguna clave se incluye en imágenes, argumentos, logs o salida.

El fixture también usa UID/GID no-root: ambos coinciden con la identidad
efectiva del host que genera la clave temporal. Así conserva el modo `0400`
sin requerir `chown` privilegiado ni habilitar lectura global. El runner valida
UID y GID como enteros seguros en el rango `1..65534` y falla cerrado si el
host no ofrece una identidad compatible. Solo el fixture recibe el montaje de
la clave hoja.

## Certificados y navegador

- Construir CA de prueba con `CA:TRUE` y `keyCertSign`, y hoja válida para el
  SAN exacto del hostname sintético. Validar cadena, propósito TLS y SAN antes
  de crear recursos Docker.
- Usar Chromium de la versión Playwright fijada actualmente en
  `apps/desarrollo-seguro/worker/package.json` (`1.65.0`) y una imagen base
  local/configurada por digest comprobado. No descargar una etiqueta mutable ni
  restaurar dependencias durante el smoke.
- Instalar `libnss3-tools` solo en una imagen efímera específica de LAB V2,
  según la autorización previa limitada al LAB. No cambiar la imagen de
  producción, el host ni la imagen/entrypoint V1.
- El build LAB puede contactar los repositorios Ubuntu configurados para
  obtener únicamente `libnss3-tools` y sus dependencias del sistema. El digest
  base debe existir localmente antes de crear sentinel/redes; `--pull=false`
  prohíbe descargar la imagen base. Una vez construida, el runtime del smoke
  no tiene egress externo.
- Aislar el estado NSS por escenario en
  `HOME=/tmp/public-audit-lab-v2/scenario-{trusted-ca,no-ca,wrong-san}` y
  `NSS_DB=$HOME/.local/share/pki/nssdb`; crear la base SQL de cada escenario
  ahí e importar el CA solo en `trusted-ca` y `wrong-san` con
  `certutil -d sql:$NSS_DB`. Cada proceso Chromium hereda exactamente el HOME y
  NSS_DB de su escenario, se cierra antes de continuar y elimina su HOME al
  terminar. Así los estados de confianza no comparten una base ni perfil. El
  contrato comprueba las rutas/env/argv y el handshake positivo con Chromium
  demuestra que consulta esa misma base; `certutil -V` por sí solo no acredita
  que Chromium confíe en ella. Playwright administra su perfil temporal; no se
  añade `--user-data-dir` manualmente a los argumentos de lanzamiento.
- Ejecutar tres procesos Chromium separados y cerrar cada uno antes de cambiar
  la base NSS: (a) con CA importado, `/redirect` llega a `/final` y TLS se
  valida; (b) con una base nueva sin CA, el mismo destino falla TLS; (c) con
  CA importado y otro hostname sintético permitido por el proxy que resuelve al
  mismo fixture, pero no figura en el SAN de la hoja, falla la validación del
  hostname. En el caso (c), la hoja debe encadenar a la CA confiada: el fallo
  demuestra la validación SAN y no vuelve a probar únicamente confianza de CA.
  El proxy añade el hostname negativo solo para esta IP/puerto fixture. No
  conservar perfiles.

## Diagnósticos permitidos

El runner imprime solo etapa, códigos allowlisted y booleanos de aceptación:
CA/cadena, NSS, proxy, destino final, TLS confiable, rechazo TLS sin CA,
rechazo TLS por SAN, egress directo bloqueado, topología, sentinel y cleanup.
No imprime hostname,
URL, título, texto/payload, IP, certificado PEM, claves, stderr raw, argumentos
Docker ni mensajes/stack de excepción. Los logs de contenedores no contienen
tráfico del navegador; la salida de Chromium va por un canal efímero que el
runner consume y reduce a esos resultados.

## Cleanup y fallo seguro

Un `trap` de salida/interrupción intenta eliminar solo contenedores, redes e
imágenes del smoke etiquetados con el UUID y rol esperado; nunca elimina la
imagen base compartida. Antes de borrar cada recurso verifica ownership;
cualquier inspección o eliminación no verificable falla el smoke. Nunca se
llama a `docker prune`. Al final se comprueba que no quedan
recursos del run y que el sentinel sigue presente; solo entonces el runner
elimina su sentinel y verifica esa eliminación. Si cualquier aserción falla,
no se produce un éxito aunque la limpieza posterior termine bien.

## Archivos esperados para implementar este incremento

- `apps/desarrollo-seguro/worker/scripts/public-audit-lab/chromium-smoke-v2/`
  con fixture HTTPS, generador/validador de certificados y prueba Chromium
  pequeña, cada módulo con contrato acotado.
- `apps/desarrollo-seguro/worker/scripts/public-audit-lab/images/Dockerfile.chromium-smoke-v2`
  (imagen LAB independiente; Playwright fijado y NSS tools solo aquí).
- `apps/desarrollo-seguro/worker/scripts/public-audit-lab/chromium-smoke-v2.contract.mjs`
  con pruebas de topología, argv, certificados, restricciones, diagnósticos y
  teardown.
- `scripts/run-public-audit-capture-chromium-smoke-lab-v2.sh` y un script
  dedicado `lab:chromium-smoke-v2` en `apps/desarrollo-seguro/worker/package.json`.
- `doc/public-audit-capture-chromium-smoke-lab-v2.md` tras terminar e
  implementar la verificación.

Los nombres son límites previstos: el trabajo no debe editar las rutas V1, el
Dockerfile de producción, `docker-public-audit-capture-session-opener-v2.ts`,
el bridge V2 ni Worker/API/persistencia. No se añaden dependencias npm ni se
restauran paquetes. Si no está disponible localmente la imagen base fijada o
las dependencias existentes, se informa el bloqueo en lugar de descargar o
instalar software no autorizado.

## Criterios de aceptación

1. Las pruebas contractuales corren sin Docker y verifican certificados,
   límites de hostname/puerto del proxy, imagen/Playwright fijados, permisos
   NSS DB path/env exactos, importación de CA, ausencia de flags TLS inseguros,
   recursos con ownership del run y diagnósticos sin datos sensibles.
2. El gate real muestra navegación HTTPS permitida por proxy a `/redirect`,
   respuesta 302 y destino final `/final` con status 200; el output solo expone
   booleanos/códigos de estado allowlisted.
3. Chromium acepta la hoja únicamente con CA presente, rechaza TLS con base NSS
   nueva sin CA y rechaza el hostname alternativo con CA presente y SAN
   incorrecto. La prueba de SAN distingue hostname inválido de CA no confiable.
   Los tres casos usan Chromium real y validación TLS normal; no se permiten
   mocks de socket ni bypasses de certificado.
4. Inspección Docker confirma ambas redes `Internal=true`, membresías exactas
   (fixture solo en red fixture, proxy en ambas, Chromium solo en red job),
   ningún `PortBinding`, ninguna red del browser hacia fixture/egress y
   ninguna ruta de Internet para el proxy. Pruebas desde Chromium confirman que
   conectar directamente a la IP del fixture falla y que el proxy rechaza
   destinos no incluidos en la allowlist.
5. Cleanup elimina solo recursos del UUID; no quedan recursos del run, el
   sentinel sobrevive a esa limpieza y luego se elimina explícitamente. Fallos
   de cleanup fallan el runner sin afectar recursos ajenos.
6. La salida completa no incluye URL/hostname, IP, payload, claves,
   certificados raw, stderr libre, stack ni texto de página.
7. El recorrido no importa módulos del capturador de producto ni V1. La única
   excepción de red permitida es el build efímero de LAB, que puede consultar
   los repositorios Ubuntu configurados para instalar `libnss3-tools` y sus
   dependencias de sistema. El fixture, el proxy y Chromium del smoke no
   contactan servicios externos; la regresión contractual LAB V1 sigue pasando.

## Verificación esperada al implementar

Desde la raíz, primero ejecutar contratos sin Docker:

```sh
pnpm --filter @desarrolloseguro/worker test:lab
```

Luego ejecutar el gate real contra el daemon Docker local, sin CI ni publicación:

```sh
pnpm --filter @desarrolloseguro/worker lab:chromium-smoke-v2
```

El runner debe fallar claramente si Docker no está disponible; no arrancar
servicios de producto ni continuar con una prueba simulada. Esta especificación
no ejecuta ninguno de esos comandos ni arranca contenedores.
