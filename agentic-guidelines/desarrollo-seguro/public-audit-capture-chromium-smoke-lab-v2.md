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

Las redes y contenedores llevan UUID y rol exactos. La imagen V2 construida para
el smoke también lleva esas etiquetas; la imagen base fijada es compartida y
nunca se elimina en cleanup. El browser y el proxy usan UID no privilegiado,
`cap-drop ALL`, `no-new-privileges`, filesystem de solo lectura, límites de
recursos y tmpfs acotado. No se publican puertos host ni se usan redes
`host`/default. El browser no recibe el Docker socket. La clave CA, clave hoja
y certificado se generan dentro de un directorio temporal con permisos
restrictivos; la clave hoja se monta de solo lectura solo en el fixture.
Ninguna clave se incluye en imágenes, argumentos, logs o salida.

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
- Fijar `HOME=/tmp/public-audit-lab-v2` y
  `NSS_DB=$HOME/.local/share/pki/nssdb`; crear la base SQL ahí e importar el CA
  usando `certutil -d sql:$NSS_DB`. Chromium hereda exactamente ese `HOME`. El
  contrato comprueba las rutas/env/argv y el handshake positivo con Chromium
  demuestra que consulta esa misma base; `certutil -V` por sí solo no acredita
  que Chromium confíe en ella.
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
7. El recorrido no importa módulos del capturador de producto ni V1 y no
   contacta servicios externos. La regresión contractual LAB V1 sigue pasando.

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
