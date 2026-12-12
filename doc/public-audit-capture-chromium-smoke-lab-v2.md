# Laboratorio Chromium de captura pública V2

El smoke LAB V2 valida el transporte local entre Chromium, un proxy allowlist y un fixture HTTPS sintético. No ejecuta auditorías contra dominios reales ni conecta este runtime con Worker o producción.

## Ejecución

Desde la raíz del repositorio, con Docker disponible:

```sh
pnpm --dir apps/desarrollo-seguro/worker lab:chromium-smoke-v2
```

El runner crea una identidad UUID por ejecución, genera certificados efímeros y prepara un contexto Docker temporal curado. El contexto incluye el Dockerfile V2, scripts de laboratorio y las copias verificadas de `playwright` y `playwright-core` 1.65.0 ya existentes en el store local. No restaura ni instala paquetes npm y no monta el workspace en Chromium. La imagen base está fijada por digest y se construye con `--pull=false`; la imagen LAB instala `libnss3-tools` para importar la CA en un almacén NSS efímero sin omitir la verificación TLS.

Antes de crear recursos, el runner confirma que la imagen base fijada por digest ya está local. El build puede contactar los repositorios Ubuntu configurados para obtener `libnss3-tools` y sus dependencias; no descarga la imagen base. El runtime del smoke no tiene egress externo.

El runner crea dos redes Docker internas con subredes comprobadas frente a las redes presentes. Fixture y proxy usan usuario no privilegiado, límites de memoria, CPU y procesos, root filesystem de solo lectura y sin puertos publicados. El UID/GID del fixture coincide con el proceso host que generó la clave temporal; el archivo conserva modo 0400 y el montaje es de solo lectura. El proxy inicia unido a la red del navegador con el alias fijo `public-audit-smoke-proxy`; después se conecta también a la red del fixture sin alias. El proxy solo acepta CONNECT hacia los dos nombres sintéticos de la ejecución y enlaza su socket a la IP de la red del navegador.

Chromium comprueba una respuesta HTTPS 302 seguida de 200, rechazo de una CA no confiable, rechazo por hostname incorrecto, rechazo de un CONNECT ajeno a la allowlist y bloqueo del acceso directo a la IP del fixture. Cada escenario abre un proceso Chromium y un `HOME`/base NSS recién preparado. No se desactiva TLS ni se conserva el perfil.

## Salida y limpieza

La salida contiene únicamente diagnósticos JSON con etapa y código allowlisted; no incluye tráfico, certificados, claves, URLs completas ni errores brutos. Al finalizar, el runner detiene procesos que sigan activos, elimina solo recursos con etiquetas e identidad de esta ejecución y verifica su ausencia. Comprueba que la red sentinel preexistente sobrevivió, la elimina por su ID exacto y verifica también su ausencia. No usa `docker prune` ni elimina la imagen base compartida. Los certificados y el contexto temporal se borran al terminar.

La última ejecución satisfactoria pasó 49 contratos focales, ESLint, `git diff --check` y el smoke Docker: bundle Playwright, certificados, readiness de proxy/fixture, redirección HTTPS 302→200, rechazo TLS sin CA, rechazo SAN, CONNECT no permitido, bloqueo de egress, topología y supervivencia temporal del sentinel. El runner exige que la imagen base fijada por digest esté ya local y verifica que el sentinel desapareció tras retirarlo. La causa del anterior `browser_launch_failed` era el `--user-data-dir` añadido manualmente a los args de lanzamiento, que interfería con el perfil temporal administrado por Playwright; se retiró y Playwright gestiona el perfil temporal de cada proceso Chromium. La ejecución terminó con `cleanup_complete`; una comprobación posterior confirmó cero containers, networks e imágenes run-owned, y ningún sentinel residual. No se expusieron errores ni logs brutos.

## Alcance y límites

Este laboratorio comprueba el seam Docker/Chromium con tráfico sintético. El build efímero puede consultar los repositorios Ubuntu configurados solo para instalar `libnss3-tools` y sus dependencias; fixture, proxy y Chromium no contactan servicios externos y el runtime no tiene egress externo. No demuestra el comportamiento de sitios públicos, consentimiento real, descubrimiento completo de APIs del navegador, integración con la cola/Worker, persistencia, informe ni producción. La verificación del contenido de Playwright comprueba versión fijada, integridad declarada en lockfile y hashes del árbol local copiado; no constituye una verificación independiente de la firma del registro original. Los escenarios TLS sintéticos pasan; la captura pública V2 integrada y la producción siguen pendientes.
