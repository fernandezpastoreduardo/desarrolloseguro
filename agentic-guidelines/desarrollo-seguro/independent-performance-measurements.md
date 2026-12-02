# Mediciones independientes de Rendimiento público

## Objetivo

Evitar que una sonda HTTP inicial incompleta o limitada borre o invalide las
métricas completas de Lighthouse-like que Chromium haya obtenido en móvil y
escritorio.

## Comportamiento

- La respuesta HTTP inicial y los dos perfiles Chromium son observaciones
  independientes. Un error de la primera no invalida métricas completas de los
  segundos.
- Si ambos perfiles contienen todas sus métricas requeridas, `DS-QUAL-02`
  conserva las puntuaciones y calcula el resultado con la rúbrica vigente,
  aunque la sonda HTTP inicial falle por límite de tamaño u otro error de
  transporte.
- Si el tiempo de respuesta inicial se midió y supera 2.500 ms, el control
  conserva `fail` aunque los perfiles Chromium estén incompletos.
- Si falta cualquier métrica requerida de móvil o escritorio, el control queda
  `unknown`; se conservan los datos parciales y el diagnóstico de cada perfil.
- `probeErrorCode` se conserva. El informe muestra las puntuaciones y métricas
  de los perfiles completos, e indica por separado que la respuesta inicial no
  pudo medirse y el motivo permitido. No presenta por ello el análisis entero
  como incompleto ni oculta las métricas de Chromium.

## Límites

- No se modifican la rúbrica, sus umbrales, perfiles, transferencia de terceros,
  límites de seguridad/red ni resultados de criterios legales.
- No se aumenta el límite de bytes de la sonda HTTP inicial para resolver este
  caso.
- No hay reglas especiales para Heraldo ni para otros dominios concretos.

## Criterios de aceptación

1. Prueba Worker: perfiles móvil/escritorio completos más `probeErrorCode`
   `response_size_limit_exceeded`, sin `responseTimeMs` ni `responseBytes`,
   produce evidencia completa y no deja `DS-QUAL-02` en `unknown`.
2. Prueba Worker: perfiles completos con respuesta inicial medida por encima
   de 2.500 ms conservan `fail`.
3. Prueba Worker/Core: si falta una métrica requerida de cualquiera de los
   perfiles y no se midió una respuesta inicial superior a 2.500 ms,
   `DS-QUAL-02` queda `unknown` y preserva los datos parciales.
4. Excepción comprobable: si la respuesta inicial supera 2.500 ms, `fail` se
   conserva aunque falten métricas de los perfiles, y el diagnóstico de sonda
   se mantiene en la evidencia.
5. Prueba PostgreSQL: los perfiles completos con diagnóstico HTTP y la
   respuesta inicial lenta con perfiles incompletos superan la validación y se
   leen de vuelta sin pérdida.
6. Prueba Web: el informe muestra las puntuaciones móvil/escritorio y comunica
   por separado el diagnóstico de la sonda HTTP inicial.
7. Recorrido integrado local: una auditoría termina, persiste y presenta el
   informe con ambos perfiles y el límite de la sonda HTTP; no se usa un dominio
   concreto como excepción.
