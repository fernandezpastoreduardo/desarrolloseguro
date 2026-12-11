# Composición del runtime público `public-audit-v1`

## Alcance del incremento

Conectar las piezas ya probadas de T12-C3/C4 y T13-A en las raíces de
composición de API y Worker. Añadir una capacidad de runtime separada para
`public-audit-v1`, con colas, stores, proceso y permisos dedicados. La ruta
pública y el worker quedan desactivados por defecto hasta completar el
recorrido T12-E y autorizar el corte; no se admite ni procesa tráfico público
real en este incremento.

No modifica rutas ni contratos legacy, `createScanWorker`, `ScanJobProcessor`,
`ds_worker`, auditoría privada, scheduler, certificación, sello o lectura de
informes históricos. La captura original sigue solo en memoria; no se conecta
la custodia aplazada.

## Composición

- Registrar `PublicAuditController` y `PublicAuditService` en un módulo API
  dinámico solo cuando el perfil esté habilitado, con adaptadores dedicados a
  la cola/lector de jobs, informe/historial y validación de destino. Usar
  `PostgresPublicAuditJobStore` y
  `PostgresPublicAuditReportStore`; no leer ni mutar tablas legacy directamente.
- Mantener los roles PostgreSQL actuales para los usos existentes. Los nuevos
  puertos operativos se limitan a las funciones concedidas a `ds_api` y
  `ds_public_worker`; no reutilizar `ds_worker` ni conceder `SELECT` sobre
  `report_json`.
- Crear una raíz `createPublicAuditWorker` independiente que componga el loop
  T12-C, processor C3, publicación atómica C4, cliente de captura restringida,
  proyección determinista, registro de fuentes y Luna. No insertar este loop en
  `createScanWorker` ni compartir su scheduler.
- Incorporar la configuración necesaria mediante secretos montados como
  archivos cuando el proyecto ya lo hace. Rechazar variables de conexión con
  credenciales en texto plano, parámetros desconocidos, modelo distinto de
  `gpt-6-luna`, sockets con propietario/permisos inesperados y perfiles
  distintos de `public-audit-v1`.
- `DS_PUBLIC_AUDIT_V1_ENABLED` solo acepta `true` o `false`; si falta o tiene
  otra forma, el perfil permanece desactivado o el proceso falla de forma
  cerrada según el contrato de configuración. No se inicia el loop, no se
  registra el módulo/ruta y no se encola ningún trabajo cuando está desactivado.
- La imagen/servicio del Worker público es independiente del Worker privado,
  usa la misma versión de aplicación y los sockets/runtime aislados autorizados.
  El despliegue no incluye almacenamiento bruto, permisos Docker adicionales,
  scheduler público ni rutas nuevas de Grumphya.

## Validación antes de activar

1. TDD de configuración cubre falta, valores inválidos, secretos por archivo,
   modo desactivado y configuración completa; no imprime secretos.
2. Pruebas API→stores comprueban `202`, estado, informe e historial mediante
   los adaptadores dedicados y que las rutas no existen mientras el perfil está
   desactivado. Las rutas legacy conservan controller, guard y schemas.
3. Pruebas Worker prueban que el proceso nuevo reclama solo
   `public-audit-v1`, ejecuta C3 y publica únicamente por C4. El proceso privado
   conserva su misma entrada, scheduler, store y comportamiento.
4. PostgreSQL real comprueba permisos mínimos, claim, progreso, lease,
   publicación atómica, lectura por API y aislamiento de tablas legacy.
5. LAB-04 comprueba una ejecución completa con captura real aislada; fixtures
   de Luna se usan en integración salvo la prueba explícita de configuración
   real autorizada. La prueba no envía formularios reales ni escribe originales.
6. El recorrido request→capture→Luna→persistencia→estado→history→UI produce un
   informe bajo el dominio introducido, o una causa/etapa concreta sin cifra si
   falta una observación esencial. Se repiten regresiones privadas, scheduler,
   certificación y sello.
7. El perfil continúa desactivado al finalizar este incremento. Su activación
   general requiere que T12-E, benchmark/coste y todos los gates locales pasen,
   seguidos por CI, deploy y comprobaciones post-deploy autorizadas.

## Fuera de alcance

No activa aún `public-audit-v1`, no cambia el portal a consumo productivo, no
retira el motor legacy, no cambia reglas de certificación ni su scheduler, no
guarda tráfico original y no despliega a producción. Esos pasos pertenecen al
recorrido completo, corte y limpieza posteriores.
