# Controlador de polling del portal público

## Objetivo

Extraer el ciclo de temporización y cancelación del polling de análisis a un
módulo independiente de React. El portal seguirá decidiendo cómo presentar cada
`DomainStatus` y qué transición de interfaz corresponde.

## Alcance

- Esperar el intervalo configurado antes de la primera lectura y entre lecturas.
- Contar lecturas y notificar el límite configurado cuando se alcance.
- Entregar cada `DomainStatus` a un callback que indica si continúa el ciclo.
- Notificar errores de lectura solo mientras el ciclo siga activo.
- Cancelar la petición activa y el temporizador al desmontar o terminar.

## Límites de comportamiento

- Mantener intervalo de 5 segundos, máximo de 180 lecturas y `AbortSignal` usado
  por `publicScanApi.loadStatusForJob`.
- La UI mantiene identidad del trabajo, resultado fallido, informe nuevo,
  indisponibilidad, discrepancia de admisión, anuncios accesibles y mensajes.
- Mantener la misma secuencia terminal: procesar el último estado recibido antes
  de informar que se agotó el máximo de lecturas.
- Una lectura que falla termina el ciclo y se entrega al callback de error una
  sola vez; una cancelación no es un error visible.
- No cambiar ruta, payload, headers, consentimiento, criterios, puntuación ni API.

## Criterios de aceptación

1. Pruebas independientes verifican temporizador inicial, repetición, terminación
   pedida por el consumidor, límite de lecturas, error, cancelación y abort signal.
2. El componente ya no implementa timers ni `AbortController` del polling.
3. Playwright y pruebas del portal recorren cola, estado en curso, informe nuevo,
   fallo terminal, discrepancia de admisión y cambio de URL sin recargar.
4. LAB-04 vuelve a ejecutar solicitud real, progreso, reintento y publicación del
   informe mediante el stack aislado.
5. No cambian textos, estados terminales ni evidencia de auditoría.

## Verificación

Ejecutar las pruebas del controlador, la suite del portal y E2E; después repetir
calidad completa, PostgreSQL, Sonar, Lighthouse y LAB-04 en las imágenes actuales.
