# Containers de soporte del LAB V2

El módulo `lab-executor-v2-support-container-plan.mjs` prepara argumentos
deterministas para crear la fixture HTTPS y el proxy local de V2. Consume el
plan de redes y sus direcciones estáticas ya validadas, el ID inmutable de la
imagen curada, la ruta de certificados y la identidad no root de fixture.

Fixture y proxy comparten el ID de imagen. El planner fija nombres y labels del
run, identidad, límites de memoria/CPU/PIDs, filesystem read-only, capacidades
vacías, logging desactivado, `/tmp` efímero y los dos entrypoints de Node
allowlisted. La fixture recibe solo el certificado hoja y la clave montados en
read-only y la IP asignada a su red interna. El proxy recibe la IP de fixture
para su red primaria y `DS_LAB_PROXY_HOST` con la IP de browser que el proceso
usará para escuchar.

El planner devuelve únicamente argv; no invoca Docker, no arranca servicios ni
conecta redes. El runner posterior debe adjuntar la red browser y alias al
proxy mediante el planner de red existente antes de iniciarlo, comprobar la
readiness y pasar las inspecciones contractuales. Estos argumentos no habilitan
el executor ni representan una captura LAB completa.

## Creación controlada del conjunto de soporte

`lab-executor-v2-support-run-coordinator.mjs` compone los planners con puertos
locales inyectados. Antes de crear Docker resources confirma que el inventario
run-scoped está vacío, que los cinco nombres exactos esperados están libres,
que la imagen existe por ID y que puede asignar subnets sin colisiones.
Prepara certificados temporales y crea primero un sentinel de seguridad;
después crea y valida las dos redes internas y los containers `created` de la
fixture y el proxy. No inicia containers, no conecta redes y no genera tráfico.

`lab-executor-v2-support-certificates.mjs` genera la hoja TLS en
`/private/tmp/public-audit-v2-<runId>/certificates`, una ubicación local
compartida con Docker Desktop. OpenSSL valida la cadena, el uso de servidor TLS
y el SAN sintético exacto `scan-<runId>.example.net`. Las carpetas tienen modo
`0700`; al finalizar, solo quedan `leaf.key` (`0400`) y `leaf.pem` (`0444`), que
se montan read-only en la fixture. La CA privada, CSR y extensiones temporales
se eliminan al preparar el resultado.

El cleanup vuelve a comprobar ownership, ruta, modos y tipo de cada entrada.
Elimina únicamente nombres de certificado permitidos, sin recorrer carpetas ni
seguir symlinks. Un archivo extra, symlink o cambio de ownership hace fallar
cerrado la retirada y conserva el material dudoso para reconciliación; los
certificados válidos se eliminan solo después de confirmar el cleanup Docker.

Solo devuelve `support-created` si las inspecciones actuales pasan el contrato
completo. Si Docker aplica una creación y se pierde su respuesta, el
coordinador reconcilia el inventario y los nombres exactos; adopta únicamente
recursos con configuración e identidad validadas. El handle permite cerrar el
conjunto con cleanup ownership-checked y elimina certificados solo cuando el
cleanup Docker termina confirmado. Si queda una identidad o inspección incierta,
el cleanup puede retirar únicamente IDs ya validados, conserva sentinel y
certificados y reporta que hace falta reconciliar de nuevo. El port
`preserveSentinel` refuerza ese comportamiento en la capa de cleanup.

Cada operación queda limitada a 15 segundos. Las cancelaciones no interrumpen
la limpieza de seguridad; `close()` puede reintentarse tras un cleanup
incompleto. Este módulo aún no representa el comando de operador ni autoriza
una ejecución real de Docker: la integración de composición y sus pruebas LAB
son un gate posterior.

Validación local de este módulo: contrato dedicado de creación, validación de
entradas y opciones prohibidas. La suite LAB global y el lifecycle Docker se
validan en sus respectivos gates de integración.
