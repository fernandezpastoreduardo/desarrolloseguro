# Persistencia del informe de auditoría pública v1

La persistencia de `public-audit-published-report-v1` vive en
`ds_public_audit_reports`, una tabla separada de las tablas de auditoría
histórica y certificación. Guarda el DTO público completo como JSONB después de
validarlo con el parser del Core. Solo mantiene columnas auxiliares para el
identificador, hostname, perfil, estado, fecha de finalización y nota; al leer,
el store vuelve a validar el DTO y comprueba que esas columnas coinciden.

El worker escribe mediante `ds_store_public_audit_report`. Repetir el mismo
identificador y contenido es idempotente; reutilizar el identificador con otro
contenido falla. La escritura requiere un dominio existente no excluido,
`on_demand` o `monitored`; no cambia la inscripción, perfil, certificación ni
filas legacy. El API lee un informe por UUID o el historial del hostname exacto
mediante funciones dedicadas. El historial admite de 1 a 12 filas. Los dominios
excluidos no aparecen en las lecturas. El DTO es inmutable una vez guardado.

Los roles de ejecución no reciben acceso directo a la tabla: `ds_worker` y
`ds_public_worker` pueden invocar la escritura, `ds_api` puede invocar las
lecturas y `ds_retention` puede ejecutar las dos purgas. Las funciones fijan su
`search_path`, califican las tablas y revocan ejecución a `PUBLIC`.

La purga de inactividad borra informes públicos de dominios `on_demand` tras
30 días cuando el dominio no tiene certificación activa ni referencia a un
informe certificado. La purga general borra informes con más de 90 días. Ambas
funciones incluyen las filas nuevas en el total devuelto. Este almacenamiento
no conserva tráfico bruto.

## Desarrollo y comprobación

Las migraciones `085_public_audit_published_reports.sql` y
`087_allow_public_reports_for_monitored_domains.sql` se aplican mediante el
runner de migraciones de persistencia. La 087 amplía solo la elegibilidad del
escritor para dominios existentes no excluidos; la política de purga permanece
igual. El store se prueba con Vitest y la integración PostgreSQL requiere
`DS_TEST_DATABASE_URL` dirigido a loopback y
`DS_TEST_POSTGRES_ISOLATED=1`. La prueba de bootstrap de producción comprueba
los permisos efectivos de worker, API, retención y `PUBLIC`.

Las retenciones generales pueden borrar otras filas antiguas del esquema; por
eso la suite PostgreSQL solo debe ejecutarse contra una base aislada de pruebas.
