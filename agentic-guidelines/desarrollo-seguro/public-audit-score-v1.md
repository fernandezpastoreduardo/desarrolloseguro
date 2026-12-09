# Nota y proyección pública de auditoría v1

## Alcance de T03-E

Definir la forma versionada del resultado de nota y los datos de respuesta
pública que API/informe pueden consumir. No decide pesos ni deduplicación del
hecho: la fórmula, penalizaciones, severidad máxima por hecho y trazabilidad de
la rúbrica se concretan en T11. No cambia notas históricas, certificados,
sellos ni elegibilidad privada.

## Nota

- `scored` lleva un entero entre 0 y 100 y solo se admite si la observación
  esencial terminó `complete`; declara la versión exacta de la rúbrica usada.
- `not_evaluable` no lleva número y lleva uno o más motivos allowlisted.
- Cada hallazgo acreditado `grave` debe aparecer como causa de tope de 50; cada
  hallazgo acreditado `critical`, como tope de 39. La nota nunca supera el tope
  más bajo aplicable. La referencia incluye severidad y tope, no texto libre.
- El contrato no asigna puntos de penalización. T11 definirá la rúbrica completa
  y verificará que el mismo hecho solo penaliza una vez, por su consecuencia
  más grave.

## Proyección pública

La respuesta expone ejecución, dominio introducido y destino final, redirecciones
sin rutas, estados de consentimiento, cobertura agregada, referencias públicas
de evidencia/fuentes, hallazgos saneados y límites. No admite cuerpos, URLs con
query, cookies, valores de formularios, direcciones IP, rutas de almacenamiento,
texto libre ni referencias al tráfico original. Los informes históricos se leen
con sus contratos actuales.

## Aceptación

1. TDD: scoring admite los límites permitidos y rechaza nota con esencial
   incompleta, nota fuera de rango o por encima de un tope acreditado.
2. `not_evaluable` siempre tiene `value: null`; una nota publicada nunca se
   inventa ante observación esencial fallida.
3. La proyección pública rechaza campos no definidos y datos sensibles, mantiene
   dominio original y destino final en una respuesta única y limita redirecciones.
4. El contrato no calcula penalizaciones base ni decide certificación.
5. Suite Core, typecheck, lint, build y SonarQube local pasan.

## Resultado de T03-E

La prueba se ejecutó primero y falló porque el módulo no existía; tras añadirlo,
las cuatro pruebas dirigidas pasaron. Un fixture inicial usaba `.test`, sufijo
rechazado por el normalizador de hostnames del proyecto; se cambió a
`example.com`. El `quality:check` completo pasó (lint, typecheck, suites de los
cinco paquetes y build); Core terminó con 701 pruebas. `quality:sonar` completó
cobertura y SonarQube Community local indicó `QUALITY GATE STATUS: PASSED`.
Una primera ejecución de Sonar apuntó por error a `127.0.0.1:9000`; se repitió
con `SONAR_HOST_URL` explícito y pasó. No se añadieron dependencias.

El resultado es un contrato: ni la rúbrica de penalización ni la API,
persistencia o interfaz están integradas todavía. Las suites PostgreSQL
condicionales permanecieron omitidas según configuración del laboratorio.
