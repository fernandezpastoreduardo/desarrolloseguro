# Control previo al despliegue con el compose de producción

## Alcance

`scripts/predeploy-stack/run.sh` levanta en local, de forma efímera, los servicios por defecto de
`compose.production.yaml` de un árbol del repositorio, pide análisis desde la web y comprueba que cada informe se
pinta. No despliega, no publica puertos en el equipo y no toca producción.

## Reglas

1. Solo se analizan `desarrolloseguro.org`, `grumphya.com`, `casarurallola.com`, `talentoypersonas.com`, `cubbe.es`,
   `bigmat.es` y `heraldo.es`, de uno en uno. Cualquier otro dominio se rechaza antes de tocar Docker.
   Una repetición real de un dominio exige una pila limpia: durante 10 minutos la web reutiliza el informe ya hecho.
2. Las banderas son las del compose sin variables de entorno ni `.env`. La adaptación local solo cambia nombres de
   proyecto, redes, volúmenes, imágenes y la subred de `edge` (con su `DS_TRUSTED_PROXY_CIDRS`); el control aborta si cambia cualquier otra variable de un servicio.
3. Secretos y certificados se generan en cada ejecución dentro de un directorio `mktemp -d` que se borra al terminar.
   Incluye la clave de prueba de las evidencias visuales (`development_security_evidence_capture_key`, 32 bytes
   aleatorios en base64, modo 0600); los árboles que no la declaran la ignoran.
4. Solo se borran los contenedores, redes, volúmenes e imágenes creados por la ejecución. No se usa `prune`.
5. Toda espera tiene límite.

## Driver de registros

La producción escribe en journald (`ops-compose-log-limits.md`). El control fija
`DEVELOPMENT_SECURITY_LOG_DRIVER=json-file` en su entorno limpio: así funciona también donde Docker no tiene journald
(Docker Desktop) y no escribe en el journal del equipo. Por eso **no comprueba journald**; eso lo hacen el despliegue y la
ventana de la BD.

## Banderas

Una bandera es una variable `DS_*_ENABLED`. El control falla si:

- el código alcanzable desde el punto de entrada de un servicio la lee y el servicio no la declara;
- el código de un contenedor efímero la lee y el coordinador no la declara;
- un contenedor arrancado no tiene el valor que declara el compose;
- el coordinador la tiene en `true` y un contenedor efímero que la lee no la recibe en `true`.

Una ausencia intencionada se declara en `scripts/predeploy-stack/flag-exceptions.json` con servicio, bandera y motivo.

## Criterios de aceptación

- `node --test scripts/predeploy-stack/flag-reach.spec.mjs` pasa.
- Una ejecución completa termina con código 0 solo si no falla ninguna bandera y cada informe pedido queda completo
  y pintado sin errores de página. Un trabajo o informe `incomplete` es un fallo.

## Diferencias con producción

No se aplica el cortafuegos de salida del host (cambiaría `iptables` del equipo), no hay proxy público delante y la
transparencia de encargados queda apagada, como en el compose (el script de despliegue la enciende con claves reales).
Los registros van a `json-file`, no a journald.
