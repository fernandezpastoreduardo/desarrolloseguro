# Actualización de paquetes de sistema en la imagen del navegador privado

## Alcance

La imagen `development-security-privacy-browser`, basada en Playwright para Ubuntu Noble, debe incorporar las actualizaciones de seguridad disponibles para los paquetes del sistema durante su construcción. Las imágenes Playwright se publican con una base que puede quedar desactualizada entre versiones del tag.

## Comportamiento

- Actualizar el índice APT y aplicar las actualizaciones disponibles antes de purgar paquetes que no se necesitan.
- Conservar la versión fijada de Playwright y sus navegadores instalados por la imagen base.
- Mantener la eliminación de paquetes multimedia que no necesita este navegador y limpiar las listas APT al terminar.
- No debilitar ni omitir el umbral Trivy HIGH/CRITICAL.

## Criterios de aceptación

- La imagen `development-security-privacy-browser` se construye correctamente desde la base actualizada.
- El smoke test del navegador y el laboratorio público aislado pasan.
- Trivy no encuentra vulnerabilidades HIGH/CRITICAL bloqueantes en la imagen.
- Las comprobaciones completas locales afectadas pasan antes de volver a ejecutar CI.
