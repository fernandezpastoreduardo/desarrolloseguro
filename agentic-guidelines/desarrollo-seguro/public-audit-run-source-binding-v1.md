# Vinculación de ejecuciones, hallazgos y fuentes v1

## Alcance de T09-C

Añadir una composición pública de Core que valide una ejecución, resuelva sus
fuentes contra una instantánea exacta del registro y valide los hallazgos con
las referencias de evidencia y fuentes disponibles en esa ejecución. No
modificar `public-audit-run-v1`, `public-audit-findings-v1` ni sus consumidores
actuales; la composición será el límite que usará una futura orquestación
pública. No modifica la auditoría privada.

## Comportamiento

- Acepta una ejecución, una colección de hallazgos y una instantánea del
  registro `public-audit-source-registry-v1`.
- Valida primero la forma del run y resuelve cada `{sourceRef, version}` de su
  lista contra el registro, con coincidencia exacta y en el mismo orden.
- Valida cada `evidenceRef` del hallazgo contra la evidencia declarada por las
  observaciones de ese run.
- Valida `sourceRefs` y `legalBasisRefs` del hallazgo contra las fuentes
  declaradas en el run ya resueltas. Nunca basta con que una cadena tenga
  formato correcto ni con que exista en otro run o en una versión distinta.
- Devuelve las formas saneadas del run y hallazgos junto con los registros de
  fuente resueltos, sin texto, páginas ni payloads.
- Conserva los parsers independientes existentes para fixtures y lectores
  especializados. No integra esta composición con API, persistencia, Luna,
  red o custodia en este incremento.

## Aceptación

1. TDD: un caso válido conserva el orden y las versiones exactas de las fuentes
   y valida correctamente un hallazgo respaldado por observaciones del mismo
   run.
2. Se rechazan `sourceRef` huérfano, versión ausente o distinta, refs del
   hallazgo fuera del run, bases legales no declaradas en el run y evidencia
   no observada por el run.
3. La composición no amplía las formas permitidas por los parsers run,
   findings y registry, ni incluye datos fuente capturados.
4. No añade dependencias ni conecta el módulo con API, persistencia, Luna o la
   infraestructura privada.
5. Suite Core, typecheck, lint, build, integración de workspace y SonarQube
   Community local pasan.
6. El contrato terminado y sus límites se documentan en `doc/`.

## Límites

Esta composición garantiza procedencia referencial, no la autoridad,
aplicabilidad o vigencia jurídica de una fuente. No hace recuperación de
fuentes ni prueba hallazgos automáticamente; tampoco cambia cómo se calcula la
nota o la certificación.
