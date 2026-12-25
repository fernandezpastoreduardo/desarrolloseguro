# Actualización de paquetes de sistema en la imagen del navegador privado

## Alcance

La imagen `development-security-privacy-browser`, basada en Playwright para Ubuntu Noble, debe incorporar las actualizaciones de seguridad disponibles para los paquetes del sistema durante su construcción. Las imágenes Playwright se publican con una base que puede quedar desactualizada entre versiones del tag.

## Comportamiento

- Actualizar el índice APT y aplicar las actualizaciones disponibles antes de purgar paquetes que no se necesitan.
- Conservar la versión fijada de Playwright y sus navegadores instalados por la imagen base.
- Mantener la eliminación de paquetes multimedia que no necesita este navegador y limpiar las listas APT al terminar.
- No debilitar ni omitir el umbral Trivy HIGH/CRITICAL.

## Excepción temporal CVE-2026-150246

- La única excepción vigente está definida en `scripts/trivy-report-summary.mjs` (CVE, imagen, paquetes `login` y `passwd`, y fecha de caducidad). No se amplía a otras imágenes, paquetes ni CVE sin nueva decisión del desarrollador.
- Decisión del desarrollador (2026-12-18): mantener la excepción en periodos de 24 h mientras no exista parche aplicable.
- Regla de renovación: cada 24 h, antes de extender `expiresOn`, comprobar que Ubuntu noble sigue sin parche aplicable para la versión instalada y que Trivy no deja de señalarla. Si existe parche aplicable, aplicarlo en la imagen y retirar la excepción en lugar de renovarla.
- Verificación del 2026-12-18: Ubuntu noble declara corregida la versión instalada `1:4.13+dfsg1-4ubuntu3.4` y no hay versión más nueva.
- Verificación del 2026-12-19: se mantiene la misma situación (versión instalada declarada corregida, sin versión posterior; Trivy sigue señalándola). Caducidad renovada hasta el 2026-12-20 (extendida hasta el 2026-12-21 en la segunda verificación del día).
- Verificación del 2026-12-19 (segunda del día: investigación de la versión corregida y de trivy-db #726): se mantiene la misma situación (versión instalada declarada corregida, sin versión posterior; Trivy sigue señalándola por desfase de su base, issue aquasecurity/trivy-db #726). Caducidad renovada hasta el 2026-12-21.
- El 2026-12-21 se volvió a verificar lo mismo: Ubuntu noble sigue declarando corregida la versión instalada `1:4.13+dfsg1-4ubuntu3.4` (publicada en security/updates el 2026-12-16) y no hay versión más nueva en el tracker de Launchpad; la página de Ubuntu para CVE-2026-150246 no cambia; el issue aquasecurity/trivy-db #726 sigue abierto y sin comentarios, así que Trivy sigue señalándola por desfase de su base. Caducidad renovada hasta el 2026-12-22.
- Verificación del 2026-12-22: Ubuntu noble sigue declarando corregida la versión instalada `1:4.13+dfsg1-4ubuntu3.4` (USN-9867-1, 2026-12-16) y no aparece ninguna versión posterior de shadow para noble ni en la página de Ubuntu para CVE-2026-150246 ni en el listado de paquetes; el issue aquasecurity/trivy-db #726 sigue sin respuesta del mantenedor, sin PR vinculada y sin fix, así que Trivy sigue señalándola. Caducidad renovada hasta el 2026-12-23.
- Verificación del 2026-12-23: Ubuntu noble sigue con `1:4.13+dfsg1-4ubuntu3.4` como última versión de shadow (la página de Ubuntu para CVE-2026-150246 la declara corregida; en el historial de Launchpad de noble no hay posteriores; las `ubuntu5` son de Oracular); el issue aquasecurity/trivy-db #726 sigue abierto, sin comentarios, sin eventos ni PR vinculada; NVD muestra el CVE en «Awaiting Analysis». Caducidad renovada hasta el 2026-12-24.
- Verificación del 2026-12-22 (renovación de 24 h): Ubuntu noble sigue con `1:4.13+dfsg1-4ubuntu3.4` como última versión de shadow (publicada en security/updates el 2026-12-16 y en updates el 2026-12-17; la página de Ubuntu para CVE-2026-150246 la declara corregida y no hay posteriores); el issue aquasecurity/trivy-db #726 sigue abierto; NVD sigue en «Awaiting Analysis». Caducidad renovada hasta el 2026-12-25.
- Verificación del 2026-12-25 (renovación de 24 h): Ubuntu CVE-2026-150246 (ubuntu.com/security/CVE-2026-150246, consultada el 2026-12-25) declara corregido shadow en `1:4.13+dfsg1-4ubuntu3.4`, sin versión posterior para noble; Launchpad (shadow, publishinghistory, noble) muestra como última publicación `1:4.13+dfsg1-4ubuntu3.4` (security 2026-12-16, updates 2026-12-17). No hay parche aplicable. Evidencia adicional del mismo día: las imágenes locales `desarrolloseguro-privacy-browser:local-202612231752` y `:local-ee1` (construidas desde el Dockerfile actual, base `mcr.microsoft.com/playwright:v1.66.1-noble`) traen `login` y `passwd` en `1:4.13+dfsg1-4ubuntu3.4` (`dpkg-query`, contenedor efímero); en la base declarada, tras `apt-get update`, el candidato y la versión instalada son ambos `1:4.13+dfsg1-4ubuntu3.4` (`apt-cache policy`, orígenes noble-updates y noble-security sin versión posterior). La imagen ya contiene la versión que Ubuntu declara corregida, así que el aviso restante es el desfase de la base de Trivy (aquasecurity/trivy-db #726, verificado el 2026-12-23 en esta doc). Caducidad renovada hasta el 2026-12-26.
- Segunda verificación del 2026-12-25 (renovación de 24 h aprobada por el usuario): no hay imagen base ni paquete nuevos; `mcr.microsoft.com/playwright:v1.66.1-noble` ya trae `login` y `passwd` en `1:4.13+dfsg1-4ubuntu3.4`, corregida según USN-9867-1; trivy-db #726 sigue sin fix ni PR. Caducidad renovada hasta el 2026-12-27.
- Caducada la excepción, el hallazgo vuelve a bloquear el gate.

## Criterios de aceptación

- La imagen `development-security-privacy-browser` se construye correctamente desde la base actualizada.
- El smoke test del navegador y el laboratorio público aislado pasan.
- Trivy no encuentra vulnerabilidades HIGH/CRITICAL bloqueantes en la imagen.
- Las comprobaciones completas locales afectadas pasan antes de volver a ejecutar CI.
