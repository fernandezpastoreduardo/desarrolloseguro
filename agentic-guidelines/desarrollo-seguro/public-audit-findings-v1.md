# Hallazgos interpretados de auditoría pública v1

## Alcance de T03-B

Separar un hallazgo interpretado de las observaciones deterministas de T03-A.
El contrato solo valida y enlaza afirmaciones con evidencia observada y fuentes;
no ejecuta Luna, no calcula la nota, no almacena datos y no publica rutas.

## Modelo

Cada hallazgo contiene:

- identificador UUID, código estable, clase (`technical`, `privacy` o `legal`)
  y fase de consentimiento;
- estado `candidate` o `accredited`, gravedad (`low`, `moderate`, `grave` o
  `critical`) y certeza (`insufficient`, `possible`, `probable` o `confirmed`)
  como campos independientes;
- una o más referencias a evidencia ya enlazada desde observaciones del run;
- referencias de fuentes ya declaradas por el run, y referencias de base legal
  cuando la clase sea `legal`.

Un hallazgo `candidate` expresa una interpretación pendiente de acreditar y no
puede producir una penalización. Para declararlo `accredited`, la certeza debe
ser `confirmed` y debe enlazar evidencia observada. Un incumplimiento legal
acreditado requiere además al menos una base legal y fuente asociada, y su
gravedad mínima es `grave`. La penalización, deduplicación y límite de nota se
implementan en T11, no en este parser.

Los códigos son identificadores acotados, no texto libre generado por el sitio
o por Luna. El informe los resolverá a contenido presentado después de validar
la evidencia. Una base legal referencia una entrada de fuente con norma,
artículo, versión vigente, calificación, sanción, organismo y fecha de
verificación; T09 define y valida ese registro.

## Reglas del parser

- Aceptar solo campos allowlisted y reconstruir el resultado parseado.
- Rechazar UUID/códigos mal formados, fases o enums desconocidos, colecciones
  vacías/excesivas, IDs duplicados, referencias huérfanas y llaves adicionales.
- Validar las referencias contra el conjunto de evidencias y fuentes del mismo
  run. Una base legal debe pertenecer también a `sourceRefs`.
- Un hallazgo no altera la observación determinista de la que procede ni
  sustituye una etapa fallida por una afirmación.
- El contrato no recibe resúmenes arbitrarios, URLs, texto de páginas, secretos,
  valores de cookies/storage, cuerpos, credenciales ni datos de formularios.

## Aceptación

1. Pruebas TDD separan observación de hallazgo y aceptan hallazgos técnicos y
   de privacidad enlazados a evidencia válida.
2. Pruebas rechazan hallazgos acreditados sin evidencia, certeza distinta de
   `confirmed`, fuentes desconocidas, IDs duplicados, datos extra y tamaños
   inválidos.
3. Pruebas de hallazgo legal rechazan gravedad menor que `grave`, falta de base
   legal, fuente huérfana o incoherencia entre base legal y fuentes.
4. Los hallazgos `candidate` se conservan como no acreditados; este contrato no
   permite convertirlos en penalización.
5. No se modifican Luna, la nota, persistencia, API, el informe ni la auditoría
   privada.

## Resultado de T03-B

El contrato está implementado en
`apps/desarrollo-seguro/core/src/public-audit-findings-v1.ts`. El test rojo
inicial falló porque el módulo aún no existía; el verde dirigido terminó con
25/25 pruebas entre el contrato base y el contrato de hallazgos. Después pasaron
Core completo (47 archivos/690 pruebas), Worker (106 archivos/992 pruebas y 2
omitidas), los 17 contratos del laboratorio, lint, typecheck, build y la Quality
Gate de SonarQube local. No se añadieron dependencias ni se conectó el parser a
Luna, persistencia o API.
