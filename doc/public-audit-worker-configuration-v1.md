# Configuración del pool del worker público

El worker público tiene un lector de configuración y un pool PostgreSQL
propios, separados del worker privado. Este módulo aún no está conectado a un
entrypoint de producción ni a Compose; por sí solo no consume análisis.

## Activación

La configuración solo queda habilitada con
`DS_PUBLIC_AUDIT_WORKER_ENABLED=true`. Si la variable falta o vale `false`, el
módulo termina en estado desactivado sin leer archivos de secretos ni crear el
pool. Otros valores fallan cerrados. Una variable `OPENAI_API_KEY` heredada y
las variables de URL de base de datos del worker legacy también se rechazan.

Al habilitarlo, el proceso necesita rutas absolutas para:

- `DS_PUBLIC_WORKER_DATABASE_URL_FILE`: archivo con URL PostgreSQL del rol
  `ds_public_worker_login` y base `desarrollo_seguro`.
- `DS_PUBLIC_WORKER_OPENAI_API_KEY_FILE`: archivo de clave OpenAI dedicada al
  proceso público; el pool no la lee ni la recibe.
- `DS_PUBLIC_WORKER_DATABASE_TLS_CA_FILE`: CA para TLS verificado. Es
  obligatoria cuando `NODE_ENV=production`.

Los retrasos de espera opcionales son `DS_PUBLIC_WORKER_IDLE_DELAY_MS` y
`DS_PUBLIC_WORKER_ERROR_DELAY_MS`; deben ser enteros positivos de hasta
600.000 ms. Los valores predeterminados son 1.000 ms y 5.000 ms.

## Conexión PostgreSQL

En producción, la URL debe usar el host interno
`development-security-database`, puerto `5432`, base
`desarrollo_seguro` y rol `ds_public_worker_login`. No admite query string,
fragmento ni saltos de línea. La conexión verifica CA, hostname y TLS 1.2 o
posterior. El pool limita concurrencia a una conexión, con timeout de apertura
de 5 segundos, cierre por inactividad a los 10 segundos y el nombre de
aplicación `desarrollo-seguro-public-audit-worker`.

Los errores de lectura, validación y cierre devuelven códigos categóricos sin
incluir contenido de secretos ni excepciones del driver. El cierre del pool es
idempotente.

## Estado de disponibilidad

Este contrato y su módulo están implementados y probados; el proceso público,
la composición con la cola y la conexión de despliegue siguen pendientes. No
configures ni actives variables en producción todavía. El entrypoint futuro
documentará cómo montar los secretos cuando el ciclo de vida completo esté
disponible.
