# Correcciones del gate Sonar del Worker público

## Alcance

Corregir los hallazgos del Quality Gate local en el Worker de auditoría pública
sin alterar sus contratos, la captura, las comprobaciones privadas ni la
topología aprobada. Sonar debe seguir ejecutándose solo en la instancia local
según `sonarqube-runner.md` y el procedimiento de `AGENTS.md`.

## Comportamiento requerido

- El cierre del proceso duplex mantiene su deadline y resultado; la promesa
  derivada debe quedar marcada explícitamente como gestionada si solo propaga
  una resolución y el origen no puede rechazar.
- La detección de valores sensibles en el nombre del control conserva los casos
  cubiertos de URL, correo, IP, credenciales, teléfono y texto de sesión, con
  trabajo lineal y acotado por el límite de entrada existente.
- El endpoint del proxy conserva el protocolo HTTP porque es IPC entre servicios
  de la red privada aislada por ejecución. Se documenta junto al endpoint y se
  mantiene una prueba de que el executor acepta solo el alias fijo del proxy;
  cualquier supresión de Sonar se limita a esa línea y explica esta frontera.
- Las marcas de tiempo UTC canónicas se ordenan cronológicamente mediante un
  comparador explícito, sin depender de orden alfabético ni de locale. Las
  pruebas respetan la validación upstream que exige checkpoints y evidencias
  cronológicos; no relajan ese contrato solo para fabricar entradas invertidas.

## Criterios de aceptación

1. Los contratos actuales de duplex, filtrado de nombres, red privada y
   mediciones se conservan; los dos caminos que eligen la observación más
   reciente tienen pruebas de integración que verifican la hora máxima con
   entradas cronológicas válidas.
2. No se amplía el límite de entrada ni se debilita la detección de valores
   sensibles para silenciar el hallazgo de complejidad.
3. La URL del proxy no se vuelve configurable ni se expone a destinos externos.
4. Pasan las pruebas focales, lint del Worker y `git diff --check`; el análisis
   local de Sonar vuelve a indexar código y termina con Quality Gate `PASSED`.
