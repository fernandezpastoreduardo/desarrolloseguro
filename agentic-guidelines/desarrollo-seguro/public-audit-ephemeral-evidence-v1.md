# Evidencia efímera de auditoría pública v1

## Alcance del piloto

Definir cómo el auditor público procesa tráfico original sin conservarlo. En
el piloto, los bytes originales se pueden inspeccionar durante una ejecución
solo en memoria. No se conectan el almacenamiento persistente, el volumen
cifrado, la lectura de originales ni su purga. Esa capacidad queda aplazada en
[`wanna-bes.md`](../../wanna-bes.md).

Este contrato sustituye para el piloto las reglas de persistencia de originales
de T03-C y T08-A–T08-F. Los módulos de filesystem, retención y socket
existentes no se conectan al worker, API, informe, Luna ni Compose del piloto.

## Ciclo de vida y límites

- El colector puede leer solicitudes, respuestas y frames necesarios para
  obtener observaciones deterministas. Los bytes originales viven solo en
  memoria durante el análisis y se descartan al finalizar la generación del
  informe o al terminar el análisis por fallo, timeout o cancelación.
- Los buffers explícitos de payload original del colector no superan **16 MiB
  por análisis**, contando todas las fases de consentimiento. La reserva es
  atómica frente a capturas concurrentes. Al agotarse el límite, se deja de
  copiar payload, se conserva la observación metadata permitida, se registra
  fase y causa concreta y se marca la cobertura incompleta; no se publica una
  cifra si falta una observación esencial.
- No se escribe tráfico original en almacenamiento de disco, HAR, trazas,
  volcados, logs, stdout/stderr, colas, base de datos, volúmenes del host, API,
  respuesta de Luna ni informe público. Los formularios usan solo datos
  sintéticos y nunca se envían acciones reales.
- **Frames WebSocket:** la cuota de 16 MiB limita los buffers explícitos del
  capturador. Playwright entrega cada frame ya materializado por Chromium; si
  la cuota restante no alcanza, el capturador no lo copia, cierra el socket y
  marca cobertura incompleta. Un frame individual grande puede existir
  transitoriamente en memoria nativa de Chromium antes de esa decisión; no se
  afirma que la cuota limite esa asignación interna.
- Los procesos de navegador usan únicamente ubicaciones temporales respaldadas
  por memoria (`tmpfs`), sin swap para el contenedor ni montajes persistentes.
  El root filesystem permanece de solo lectura. El cierre de cada contexto y
  proceso elimina su perfil y caché temporales. El contenedor de
  captura se retira al completar, fallar, expirar o cancelar una ejecución; un
  fallo al verificar la limpieza se expone como fallo de etapa y no como éxito.
- El proceso deriva observaciones y proyecciones saneadas antes de guardar el
  informe. Las proyecciones pueden contener evidencia suficiente y no sensible
  para explicar cada hallazgo, pero nunca el payload original, secretos,
  valores de cookies, credenciales ni datos personales brutos. Solo estas
  proyecciones saneadas y el informe histórico siguen la retención pública
  vigente: purga `on_demand` por inactividad a los **30 días** cuando no hay
  certificación activa, con purga general al superar **90 días**.
- Luna recibe la entrada estructurada y saneada prevista por su contrato; no
  recibe bytes originales ni una referencia que permita recuperarlos. Las
  fuentes públicas registradas se tratan como datos no confiables.

## Requisitos de prueba antes de activar la captura

1. TDD cubre captura dentro del límite, agotamiento determinista del límite,
   fases, cancelación, timeout y errores de cierre. Las observaciones de
   cobertura y causas son estables y saneadas.
2. Un marcador sintético único colocado en una solicitud y una respuesta nunca
   aparece en los logs, stdout/stderr, mensajes entre procesos, petición a Luna,
   filas persistidas ni informe, en éxito, fallo, cancelación y timeout.
3. La integración de navegador comprueba que perfil, caché y temporales están
   dentro de tmpfs; el contenedor no usa swap ni volúmenes o rutas de host que
   reciban bytes; al terminar, no queda el contenedor ni una ubicación
   temporal accesible.
4. Si el navegador, contenedor, proxy o limpieza falla, el recorrido completo
   informa etapa y causa categórica. No degrada el resultado a un éxito ni
   publica nota si la captura esencial o la limpieza no quedan verificadas.
5. El informe persistido conserva el histórico de 90 días con evidencia
   saneada suficiente, y el lector público no expone datos brutos. La auditoría
   privada, sus rutas, contratos, autenticación, datos y pruebas no cambian.
6. No se añade una dependencia; los tests de módulo, integración, recorrido
   completo, SonarQube y laboratorio pasan antes de CI.

## Decisiones confirmadas

- **2026-12-09 — Persistencia de tráfico original:** aplazada a una fase
  posterior; el piloto lo procesa solo en memoria y lo descarta al terminar.
- **2026-12-09 — Presupuesto de captura efímera:** 16 MiB por análisis; al
  alcanzarlo, la cobertura se marca incompleta.
- **2026-12-09 — Históricos:** informes y sus proyecciones saneadas mantienen
  la retención vigente de 90 días.
- **2026-12-09 — WebSocket:** capturar hasta la cuota explícita de 16 MiB,
  cerrar y marcar incompleto al agotarla; aceptar y explicar el frame que
  Chromium puede materializar antes del callback.

## Límites

La especificación no afirma todavía que el navegador y el host de producción
cumplan la limpieza efímera. Se debe probar el contenedor real y confirmar el
comportamiento del host antes del despliegue. Los originales solo podrán
persistirse en otra fase, con una decisión y un contrato de custodia propios.
