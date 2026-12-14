# Contrato de evidencia de Rendimiento domain-v5

## Objetivo

Dar una reproducción compartida y ejecutable de la evidencia de `DS-QUAL-02`
desde la validación de ingesta hasta su lectura pública en PostgreSQL. El trabajo
comprueba que las fronteras conservan el payload y sus diagnósticos sin cambiar
la rúbrica, las puntuaciones ni la conclusión del control.

## Alcance

- Crear un corpus versionado de evidencia válida, parcial e inválida para los
  perfiles móvil y escritorio de `domain-v5`.
- Consumir el mismo corpus en las pruebas del contrato de Core y de persistencia
  PostgreSQL para cubrir validación, escritura, lectura y proyección pública.
- Comprobar campos numéricos, campos omitidos por perfil incompleto, diagnósticos,
  límites de bytes, y compatibilidad del estado del informe.
- Mantener la semántica actual: resultados incompletos permanecen sin resultado
  cuando faltan datos requeridos; no se inventan métricas ni puntuaciones.
- Mantener idéntica la prioridad de los resúmenes entre Core y el trigger de
  PostgreSQL cuando una comprobación `unknown` trae un `probeErrorCode` junto a
  evidencia específica del control. El mensaje de error de transporte prevalece
  en ambas fronteras, sin impedir la persistencia del resto del informe.

## Fuera de alcance

- Cambiar criterios, pesos, umbrales, rúbrica, puntuaciones o textos legales.
- Cambiar los estados jurídicos o la forma de presentar el informe.
- Cambiar el comportamiento del auditor, navegador, red, API o interfaz.
- Añadir dependencias, migraciones para alterar datos existentes o casos ligados
  a un hostname concreto.

## Criterios de aceptación

1. Un único fixture neutral define casos completos, parciales e inválidos de
   `DS-QUAL-02`, incluidos los dos perfiles y sus campos requeridos.
2. Las pruebas de Core prueban el mismo fixture contra la política de ingesta y
   la proyección de evidencia pública.
3. Las pruebas PostgreSQL usan el mismo fixture para guardar y volver a leer el
   informe mediante la interfaz pública y comparan sus campos con la
   expectativa exacta.
4. Los casos inválidos cubren valores fuera de rango y códigos de diagnóstico
   rechazados por SQL. El caso parcial cubre una métrica requerida ausente y
   conserva el diagnóstico como `unknown`; ninguna frontera lo transforma en
   una medición favorable.
5. Un caso parcial válido conserva los datos observados y su diagnóstico sin
   eliminar datos del otro perfil ni alterar el estado terminal del informe.
6. El recorrido integrado LAB-04 sigue verificando el flujo completo con
   artefactos productivos. Las pruebas de este corpus no lo sustituyen.
7. Se documentan la suite y el contrato para personas. Ningún cambio altera los
   criterios o resultados jurídicos del informe.
8. La integración PostgreSQL guarda y vuelve a leer un informe domain-v5 cuando
   `DS-QUAL-02` contiene simultáneamente un diagnóstico de perfil y un
   `probeErrorCode`; el resumen público coincide exactamente con Core.

## Revisión de cierre

Si el contrato vigente no admite uno de los casos que la implementación actual
ya produce, se detiene el cambio antes de ampliar el contrato y se presenta la
diferencia para decisión. Este slice no autoriza cambios de semántica.
