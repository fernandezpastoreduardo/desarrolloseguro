# Límite de logs de los contenedores de Compose (LOGLIM)

## Alcance

Los servicios de `compose.production.yaml` escriben con el driver `json-file`. Sin opciones, el fichero crece sin límite.
Cada servicio lleva el mismo límite, con las cifras de la rotación de la BD (OPS2R): **`max-size: 50m`, `max-file: 5`**.
Se definen una sola vez (`x-ds-logging`) y cada servicio las referencia.

**La BD (`development-security-database`) queda fuera a propósito.** Cambiar su bloque de Compose cambia su hash de
configuración, y una orden `up` que la nombrara la recrearía sin copia previa ni ventana. Su límite lo pone la ventana
manual con `docker/log-rotation/compose.db-logging.yaml` (`ops-log-rotation-window.md`, rama OPS2R).

Fuera de alcance: los contenedores que el coordinador crea con `docker run` (no son servicios de Compose), el proxy
público del VPS, journald y syslog.

## Efecto al desplegar

Docker fija las opciones al crear el contenedor. Los servicios que el despliegue recrea toman el límite entonces, y el
log del contenedor anterior se borra con él.

## Lo que no garantiza

Es un límite de tamaño, no de edad: un servicio con poco tráfico y sin despliegues puede conservar entradas de más de 30
días. La condición de rotación forzada del dictamen 29 E.3 sigue sin cumplirse, así que la política de privacidad
publicada no cambia.

## Criterios de aceptación

`node scripts/test-development-security-compose-policy.mjs` comprueba:

- cada servicio salvo la BD referencia el límite, incluido cualquiera que se añada después;
- la BD no declara `logging`;
- con Docker disponible, la configuración resuelta por `docker compose config` da esos mismos valores.
