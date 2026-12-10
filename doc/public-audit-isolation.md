# Aislamiento del runtime legacy verificado

Este documento describe el executor aislado que existe para el runtime
legacy/T04. Su `--network none` y socket Unix no describen ni autorizan el
capturador browser público nuevo. Para este último se aprobó una red Docker
`internal` efímera por análisis, compartida solo por el browser y su proxy; el
proxy también se conecta a la red de egress controlada. Esa topología todavía
no está conectada a jobs públicos. El contrato de implementación está en
[`public-audit-capture-runtime-network-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-capture-runtime-network-v1.md).

El runtime actual separa la coordinación, la captura y la salida de red. El
coordinator crea recursos Docker efímeros por trabajo. El executor recibe solo
el perfil y hostname mediante un protocolo acotado y corre con `--network none`,
filesystem de solo lectura, usuario no root, capacidades retiradas,
`no-new-privileges`, límites de procesos/CPU/memoria y `/tmp` acotado. Solo
comparte un socket Unix de egress de solo lectura; el broker controla la
resolución y la conexión a direcciones públicas verificadas. La política del
broker de transporte admite direcciones globales IPv4 e IPv6; el proxy del
navegador heredado fija IPv4.

Se validó localmente con `scripts/verify-executor-sandbox.sh`. El smoke real
confirmó el rechazo de ejecución sin broker, el rechazo de una solicitud de
scope inválido, el rechazo de observaciones vacías, el socket `0660` propiedad
de `1000:1000`, ausencia de red en el executor, límites de sandbox y limpieza
del coordinator. El Worker había pasado su suite y el recorrido PostgreSQL en
la tarea de barrera privada.

El contenedor aislado no pudo resolver `example.org` durante el probe del smoke
(`EAI_AGAIN`); por tanto, ese run solo prueba el rechazo fail-closed y no sirve
como evidencia de conectividad pública. Las pruebas deterministas de transporte
usan fixtures locales y prueban DNS pinning, direcciones IPv4/IPv6 públicas,
denegación de direcciones especiales y bloqueo de DNS mixto/rebinding.

El transporte actual de páginas sigue redirects dentro del hostname autorizado
y su alias `www`. Aún no sigue una redirección superior a un dominio externo.
T06 debe añadir esa capacidad con autorización de destino por salto, puertos y
esquemas limitados, repinning DNS, retirada de credenciales del origen y prueba
de que se analiza el destino final antes de publicar el nuevo motor.
