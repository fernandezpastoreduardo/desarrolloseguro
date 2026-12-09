# Contrato versionado del motor público de auditoría

> **Decisión de piloto:** el tráfico original se procesa solo en memoria y se
> descarta al terminar. No se crean referencias persistidas a originales. La
> regla reemplaza la custodia de 30 días descrita en esta versión; véase
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).

## Alcance de T03

Esta especificación define los límites de datos entre captura pública,
evaluación determinista, interpretación Luna, persistencia, API e informe. Se
implementa dentro de `apps/desarrollo-seguro`; no crea un contrato nuevo con
Grumphya ni modifica el contrato privado D-01/D-08 o la proyección interna de
14 estados.

La captura de red se ejecuta en infraestructura propia aislada. El contrato de
auditoría transporta metadatos estructurados, resultados y referencias de
evidencia; no transporta tráfico bruto ni secretos. Para el piloto, solo se
persisten proyecciones saneadas dentro del informe histórico.

## Fuentes de requisitos y compatibilidad

- La decisión de producto procede del plan de transición autorizado en la
  conversación: observación determinista, fases de consentimiento, fuentes,
  certeza, cobertura, límites y separación entre nota ética y certificación.
- El inventario T01 identifica los consumidores existentes: `ScanJobProcessor`,
  el store compartido, API, portal, historial, schedulers, certificación y sello.
- Los informes históricos son de solo lectura y conservan su versión y su
  interpretación original. No se reescriben migraciones aplicadas.
- Las rutas públicas actuales pueden seguir atendiendo a sus clientes mientras
  la API adapta los nuevos informes; los tipos de auditoría privada conservan
  su esquema vigente. Esta especificación no autoriza cambiar rutas HTTP,
  autenticación, retención de informes ni reglas de certificación.

## Contrato de ejecución `public-audit-run-v1`

Cada ejecución nueva debe persistir un sobre versionado e inmutable con:

- versión exacta del contrato, revisión del perfil, versión de reglas
  deterministas, versión del evaluador Luna y referencias de fuentes usadas;
- identificador único de ejecución, hostname introducido normalizado, instante
  de inicio y fin, versiones del perfil, reglas deterministas y modelo Luna,
  y destino HTTP final observado;
- una secuencia ordenada de redirecciones con hostname de origen y destino y
  estado HTTP. No incluye rutas ni query strings en la proyección; el detalle
  bruto sigue bajo custodia;
- resultado terminal (`complete`, `incomplete`, `failed`) y una lista de etapas
  con estado y diagnóstico concreto allowlisted;
- fases observadas (`before_consent`, `rejected`, `accepted`, `withdrawn`) con
  estado explícito: observado, no disponible, bloqueado o fallido;
- observaciones deterministas separadas de hallazgos interpretados. Cada
  observación identifica control, instante, fase, resultado (`pass`, `fail`,
  `inconclusive`, `not_observed`), severidad, certeza, resumen seguro y refs de
  evidencia;
- un inventario de referencias tipadas a evidencia y fuentes; las referencias
  no revelan URL con query, valores de cookies, credenciales, contenido de
  formularios, payloads, headers secretos, identificadores personales ni
  respuesta bruta;
- cobertura observada, controles no ejecutados, causa concreta de cada hueco y
  límites del análisis; no se sustituye una etapa esencial fallida por una nota
  parcial con apariencia de completa.

El registro original introducido y el destino final pertenecen a la misma
ejecución y al mismo informe de dominio. Cada salto observado se conserva en
orden para análisis interno. La presentación puede resumir redirecciones
habituales y debe explicar los saltos sospechosos, sin eliminar evidencia ni
atribuir por IP la empresa, servicio o jurisdicción.

## Límites entre contratos

1. **Captura determinista:** emite hechos de red/navegador y sus observaciones
   fallidas. No consulta el modelo para DNS, TLS, conectividad, HTTP o cabeceras.
2. **Luna:** recibe evidencia saneada y metadatos de procedencia; produce
   hallazgos ligados a referencias de evidencia, nivel de certeza, explicación
   acotada y comprobaciones solicitadas de un catálogo de herramientas
   restringidas. No recibe acceso libre a red ni a secretos.
3. **Evidencia efímera:** procesa el tráfico original en buffers acotados de
   memoria, sin persistirlo ni enviarlo a Luna. El informe y el historial de 90
   días contienen solo proyecciones saneadas. El almacenamiento de originales
   queda para una fase posterior según
   [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md).
4. **Puntuación:** consume hallazgos acreditados y certeza; distingue gravedad
   de confianza, deduplica un mismo hecho por su consecuencia más grave y
   aplica los topes de la rúbrica T11. No decide elegibilidad de certificación.
5. **API e informe:** publican solo la proyección segura, cobertura, fuentes,
   estados y límites. No exponen tráfico bruto, secretos ni evidencia sensible.

## Evolución y validación del contrato

- El parser valida versión, campos obligatorios, enumeraciones, cardinalidad y
  límites de tamaño; campos desconocidos no cambian silenciosamente su
  significado.
- Un cambio incompatible requiere una versión nueva y una política de lectura
  explícita. Un cambio aditivo conserva significado y se cubre con pruebas de
  contrato para productor y consumidor.
- Las filas de informes actuales se leen mediante sus parsers históricos; la
  migración al nuevo sobre no cambia los datos existentes ni la función SQL que
  protege la proyección privada.
- Los diagnósticos almacenables contienen etapa y código seguro, nunca texto de
  excepción, URL sensible, cuerpo de petición o credenciales.
- No se crea un segundo modelo de dominio que duplique la proyección privada.
- Cada referencia de fuente usada resuelve a una entrada versionada del
  inventario de fuentes de esa ejecución; no se acepta una referencia huérfana.

## Criterios de aceptación de T03-A: sobre base

- Tipos y parser versionados para el sobre base, fase, observación,
  referencias, cobertura y códigos de causa de etapa, en módulos pequeños y
  sin dependencias externas.
- Pruebas TDD que aceptan un fixture válido mínimo por etapa y rechazan versión
  desconocida, campos requeridos ausentes, enumeraciones inválidas, exceso de
  tamaño y datos sensibles no permitidos.
- Pruebas de contrato de serialización/deserialización; compatibilidad de
  lectura histórica y la proyección privada se mantienen en sus suites
  existentes. La integración con worker, persistencia y API queda como puerta
  de T12, cuando el motor produzca el sobre completo.
- El build y typecheck de paquetes afectados pasan. El contrato de Core es
  aditivo y todavía no cambia informes persistidos ni rutas de API.
- Esta implementación de base se documenta ahora en `doc/`; la guía de
  operación del recorrido integrado se completará en T12.

## Estado y subcontratos pendientes de T03

`public-audit-run-v1` es solo el sobre base T03-A. No se debe declarar T03
completo ni conectarlo a persistencia/API hasta definir y validar los
subcontratos restantes, cada uno con especificación previa y pruebas propias:

- **T03-B — Hallazgos interpretados (implementado):**
  `public-audit-findings-v1.ts` separa hallazgos de las observaciones
  deterministas, enlaza evidencia y fuentes, distingue certeza de gravedad y
  exige referencias de base legal para infracciones acreditadas, según
  `agentic-guidelines/legal-evidence-and-sanctions.md`. Su contrato y límites
  están en `public-audit-findings-v1.md`; todavía no invoca Luna ni calcula
  penalizaciones.
- **T03-C — Proyecciones y permisos de evidencia (implementado como contrato):**
  `public-audit-evidence-projections-v1.ts` distingue originales, referencias
  saneadas y proyección pública, y deriva lectores sin aceptar un override.
  No habilita almacenamiento bruto; T08 debe decidir qué cuerpos conservar y
  qué backend aplica el rol `authorized_staff`.
- **T03-D — Diagnósticos y límites (implementado como contrato):**
  `public-audit-diagnostics-v1.ts` define códigos concretos allowlisted,
  efecto sobre etapa/cobertura y límites por ejecución/fase/control. El sobre
  base y la persistencia se conectarán en T12.
- **T03-E — Nota y respuesta pública (implementado como contrato):**
  `public-audit-score-v1.ts` tipa nota/no evaluable, topes acreditados y una
  proyección pública saneada. La política de penalizaciones se implementa en
  T11 y la integración en T12.

## T09-A — Registro versionado de fuentes

`public-audit-source-registry-v1.ts` define metadatos de procedencia,
jurisdicción, revisión y licencia, además de resolver refs contra una versión
exacta del registro. No descarga fuentes ni guarda extractos. No está conectado
al parser del run, Luna, API o persistencia; la integración queda para T12.
Catálogos actuales de privacidad, proveedores y reglas legales son candidatos
a migración solo tras validar cada fuente y su procedencia; este contrato no
los trata como aprobados automáticamente.

La lectura de informes históricos sigue delegada a sus parsers actuales; T12
añadirá una prueba de integración que contraste una fila histórica real con su
proyección sin cambiar campos, nota, certificación ni sello.

## Límites que quedan para tareas posteriores

Este contrato no decide todavía el catálogo completo de observaciones,
selectores/acciones para el consentimiento, formato definitivo de custodia,
lista de fuentes, herramientas Luna, texto de hallazgos legales ni fórmula de
rúbrica. Cada uno se especifica antes de implementar en su tarea T05–T11. No se
envían formularios ni se accionan controles del sitio que puedan crear una
cuenta, pagar, enviar datos reales o causar daño.
