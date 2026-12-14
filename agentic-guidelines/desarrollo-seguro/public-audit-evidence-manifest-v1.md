# Manifiesto de custodia de evidencia pública v1

> **Estado del piloto:** este diseño de manifiestos persistentes de originales
> queda aplazado. La regla vigente es
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md):
> los bytes originales se procesan solo en memoria y se descartan.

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

## Decisiones y continuidad de T08

- **Decisión del desarrollador (2026-12-09):** opción 2, retener selectivamente
  cuerpos originales necesarios para respaldar hallazgos; no guardar cuerpos
  irrelevantes, archivos subidos ni credenciales; los formularios se prueban
  con datos sintéticos sin enviarlos. Si no puede descartarse que un cuerpo
  contenga credenciales o datos personales, se conservan sus metadatos/huella,
  no el contenido.
- Las decisiones de backend, cuota, límite por artefacto, permisos y borrado
  verificable se especifican en
  [`public-audit-evidence-custody-v1.md`](public-audit-evidence-custody-v1.md).
  No se conectará captura persistente hasta implementar y verificar ese
  contrato, incluido su preflight de host.
- Inventario confirmado el 2026-12-09: `compose.production.yaml` configura
  PostgreSQL y servicios de aplicación, pero no un almacén de objetos. El
  volumen del worker es efímero y no sirve como custodia persistente. La
  función `ds_purge_expired_reports` de
  `persistence/migrations/001_scan_storage.sql` aplica una ventana mínima de
  90 días a informes; no se puede reutilizar para originales con retención a 30
  días. `037_public_internal_audit_summary.sql` guarda solo un resumen privado
  validado de 14 criterios, no tráfico original, y revoca acceso de `PUBLIC`;
  no establece una identidad humana autorizada. Por tanto, el repositorio no
  justifica elegir PostgreSQL ni otro backend para custodia.
- El catálogo cerrado de tipos, la regla de elegibilidad sensible y los límites
  por artefacto/run se enumeran en
  [`public-audit-evidence-custody-v1.md`](public-audit-evidence-custody-v1.md).
  La captura debe aplicar esos límites antes de aceptar cuerpos. No se instalará
  una dependencia sin aplicar las autorizaciones de `AGENTS.md`.
- Los informes públicos tienen retención propia y no se cambia desde T08-A.
