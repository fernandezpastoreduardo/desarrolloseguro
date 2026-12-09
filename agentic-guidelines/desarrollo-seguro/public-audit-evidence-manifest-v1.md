# Manifiesto de custodia de evidencia pública v1

## Alcance de este incremento T08-A

Definir un contrato interno, versionado y saneado que permita verificar la
integridad y la vigencia de cada artefacto original de una ejecución pública.
Este contrato no implementa todavía captura ni almacenamiento de cuerpos; no
selecciona backend, permisos físicos, cifrado, catálogo de formatos ni tamaños
máximos. Esos límites deben definirse antes de conectar productores con
custodia.

## Comportamiento

- El manifiesto identifica la ejecución mediante el UUID del run y cada
  artefacto mediante un UUID opaco generado para ese artefacto; no se usan
  rutas, URLs ni texto proporcionado por la página como identificador.
- Por artefacto registra instante de captura, SHA-256 del contenido original,
  longitud en bytes, versión del formato, versión del colector, fase de
  consentimiento y fecha de eliminación.
- La expiración de cada artefacto original es exactamente 30 días después de su
  captura. El cálculo usa tiempo UTC; las fechas se serializan como ISO-8601 con
  `Z` y precisión de milisegundo.
- Las referencias de artefacto son únicas dentro del manifiesto. Los hashes
  validan formato e integridad en el backend; dos artefactos con contenido
  idéntico pueden compartir hash. Longitud y tiempo son datos verificables, no
  estimaciones.
- El parser acepta solo campos permitidos, rechaza valores extra y devuelve un
  objeto reconstruido. El manifiesto no contiene bytes, nombres de archivo,
  MIME, URLs, texto de tráfico, valores de cookies ni datos de formularios.
- El manifiesto de originales es privado. Luna y el informe público reciben
  solo referencias y proyecciones saneadas definidas en tareas posteriores.
- La retención del manifiesto/artefacto original es independiente de la
  retención de informes y del historial. El borrado posterior del artefacto no
  reescribe informes ni métricas históricas.

## Aceptación de T08-A

1. Pruebas de contrato aceptan un manifiesto con varios artefactos, incluso
   contenido repetido, y rechazan
   campos desconocidos, UUID/ref inválidos, hash mal formado, longitud
   insegura, fase inválida, fechas fuera de orden, expiración distinta de
   captura + 30 días y referencias duplicadas.
2. Pruebas de serialización muestran que un secreto sintético no puede formar
   parte de este contrato y no aparece en su representación aceptada.
3. La versión y las reglas de fecha se documentan para los siguientes módulos
   de custodia; las referencias existentes del run v1 conservan su forma.
4. No se modifica persistencia, API, lector histórico, programación, sello ni
   certificación.

## Decisiones aún necesarias antes de almacenar cuerpos

- La selección de tipos de cuerpos/respuestas que se conservan en bruto está
  pendiente de decisión del desarrollador. Hasta recibirla no se conectará el
  manifiesto a captura de payloads.
- El repositorio actual usa PostgreSQL para informes y schedulers; no se ha
  identificado un almacén de objetos para tráfico bruto. El backend de custodia
  requiere una especificación propia, incluida su barrera de acceso humano,
  aislamiento respecto de API/Luna y prueba de borrado a 30 días.
- Los informes públicos tienen retención propia y no se cambia desde T08-A.
