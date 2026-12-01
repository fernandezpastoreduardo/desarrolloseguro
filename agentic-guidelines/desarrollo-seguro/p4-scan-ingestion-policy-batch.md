# Corte P4: políticas de ingesta de observaciones

## Objetivo

Descomponer `core/src/scan-ingestion-policy.ts` en políticas puras pequeñas
para que el contrato del perfil, la limpieza de evidencias y la proyección del
resultado se puedan leer y comprobar por separado. La fachada conserva la
orquestación de saneamiento e integración.

## Alcance

Extraer en este lote, como máximo, tres módulos sin efectos externos:

1. **Contrato de perfil y cobertura:** perfiles admitidos, controles por perfil,
   contrato de rutas/métodos y validación de cobertura completa.
2. **Saneamiento de evidencias:** allowlist de campos, validación de tipos y
   límites de valores utilizados por los controles.
3. **Proyección de comprobaciones:** evidencia requerida, predicados de
   superación/incumplimiento y derivación de estado, resumen y limitación.

`scan-ingestion-policy.ts` queda como fachada del flujo que valida el perfil,
normaliza el alcance, sanea las comprobaciones y construye el payload final.
La política `domain-v5-performance-ingestion-policy.ts` ya extraída permanece
como autoridad única para su saneamiento y precedencia. No se crean registros
paralelos de perfiles, controles, rutas, campos o mensajes.

## Fuera de alcance

- No se cambia navegación, adquisición, persistencia, API ni presentación.
- No se modifica la interpretación legal, ningún criterio, estado, puntuación,
  severidad, perfil, allowlist, texto público ni payload serializado.
- No se cambia la semántica de DS-QUAL-02 ni su precedencia.
- No se borra código ni tests por falta aparente de uso.
- No se añaden dependencias.

## Reglas de compatibilidad

- Conservar literalmente los perfiles y el contrato de cobertura existentes,
  incluidos límites inclusivos/exclusivos, controles repetidos, rutas y métodos.
- Conservar el orden de validación y los códigos/resultados de cada rechazo.
- Mantener los límites actuales de alcance, comprobaciones, cantidad de
  evidencias y valores seguros.
- Mantener exactamente la normalización de evidencia y las salidas de resumen,
  limitación, estado y resultado.
- En cada comprobación conservar el orden: allowlist/saneamiento de evidencia;
  validación de evidencia de redirección (`scan_evidence_invalid`); rechazo de
  DNS privado/reservado; y derivación de estado. No mover esas validaciones a
  una etapa posterior ni convertir sus rechazos en `unknown`.
- Conservar casos especiales, entre ellos perfiles no soportados, cobertura
  duplicada o incompleta, DNS privado/reservado, HEAD 405/501, TLS sobre HTTP,
  completitud de privacidad `domain-v4` y precedencia de rendimiento `domain-v5`.

## Criterios de aceptación

- Cada módulo extraído tiene pruebas directas de su contrato y puede ejecutarse
  independientemente.
- Las pruebas de `scan-ingestion-policy` conservan la fachada como oráculo de
  equivalencia: mismos errores, orden, estados, resúmenes, limitaciones, métricas
  sanitizadas y payload final.
- Pasan las suites Core relacionadas con ingesta, perfiles, privacidad y
  rendimiento, más lint y typecheck de Core.
- Pasa `ci:verify quality`; también PostgreSQL aislado, Playwright/Lighthouse,
  LAB-04 integrado desde solicitud hasta informe presentado, SonarQube y Trivy
  sobre las imágenes actuales y PostgreSQL candidato.
- Después de todas las puertas locales, CI del PR pasa sus cinco gates. No se
  ejecuta deploy durante P4.

## Evidencia a registrar

Actualizar el seguimiento P4 y `doc/development.md` después de completar las
pruebas locales y CI. Registrar los conteos de suites, estados de cada gate,
SHA y resultado de CI por separado; no declarar cerrado el lote antes de CI
verde.
