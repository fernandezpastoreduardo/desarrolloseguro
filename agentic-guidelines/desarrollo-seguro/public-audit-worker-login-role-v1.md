# Login dedicado del worker público v1

## Motivo y alcance

La provisión ya crea `ds_public_worker` como rol `NOLOGIN` con permisos de
funciones limitados a la cola e informes públicos. El worker productivo aún no
puede autenticarse con ese grupo. Añadir una identidad de login separada,
`ds_public_worker_login`, que sea miembro únicamente de `ds_public_worker`, y
permitir que el proceso público lea su propia URL de conexión desde un secreto
dedicado.

Este cambio no altera las credenciales ni grants de `ds_worker`, `ds_api`,
`ds_read`, schedulers o migrador; no da DML directo a ningún worker; no cambia
el esquema de auditoría ni activa la auditoría pública.

## Reglas de rol

- `ds_public_worker` continúa `NOLOGIN`, `NOSUPERUSER`, sin creación de roles,
  sin bypass RLS y con sus grants de funciones actuales.
- `ds_public_worker_login` es un principal administrado con login, password
  obligatorio, flags no privilegiados y sin membresía heredada excepto
  `ds_public_worker`. No es miembro de `ds_worker`, `ds_read`, `ds_api` ni
  `ds_retention`.
- Solo `ds_public_worker_login` recibe `CONNECT` a `desarrollo_seguro` además
  de los roles que ya lo necesitan. Los grants operativos siguen asociados al
  grupo `ds_public_worker`, no al principal de login directamente.
- La provisión rechaza nombres ocupados por roles no administrados y cualquier
  membresía inesperada, del mismo modo que las otras identidades.
- El proceso recibe `DS_PUBLIC_WORKER_DATABASE_URL_FILE`; valida URL Postgres,
  host/base permitidos, usuario exacto `ds_public_worker_login`, password no
  vacío y ausencia de parámetros/query/fragment. El password nunca va en env,
  logs o diagnósticos.
- Compose y laboratorios montan un secreto separado de solo lectura y TLS
  verificado. El worker privado no monta ese secreto y mantiene
  `DS_WORKER_DATABASE_URL_FILE` sin cambios.

## Aceptación TDD

1. Pruebas de provisioning aislado verifican creación/actualización del login,
   su membresía exclusiva, rol de grupo aún `NOLOGIN`, grants efectivos del
   grupo y ausencia de DML, `SET ROLE` privado, `ds_read` o permisos de
   scheduler para el principal.
2. Pruebas rechazan colisión de nombres, password ausente, grant/membresía
   inesperada y drift de atributos seguros.
3. Las pruebas de configuración aceptan el usuario/base correctos y rechazan
   usuario `ds_worker`, base distinta, host/URL inválidos, query, hash,
   credencial ausente o ruta de secreto relativa.
4. El Compose renderizado verifica que solo el servicio público monta el
   secreto y socket capture-only necesarios; el worker privado no ve la nueva
   credencial ni sockets/capacidades públicas.
5. Migraciones y grants de funciones no cambian. Suites de provisioning,
   Compose, auditoría privada y PostgreSQL pasan localmente antes de CI.
6. Documentar la nueva credencial requerida para provisioning/deploy en `doc/`
   y actualizar los fixtures de laboratorio sin poner secretos en Git.
