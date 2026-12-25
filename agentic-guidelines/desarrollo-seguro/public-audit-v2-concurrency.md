# Dos análisis públicos V2 a la vez

Estado: implementado detrás de `DS_PUBLIC_AUDIT_V2_CONCURRENCY`, **apagado** (valor 1).

## Objetivo

Que el worker pueda llevar 2 análisis a la vez sin que uno altere al otro, y en particular sin que la carga ajena
degrade las métricas de rendimiento medidas de la página.

## Variable

`DS_PUBLIC_AUDIT_V2_CONCURRENCY`: `1` (por defecto, también sin definir) o `2`. Cualquier otro valor aborta el
arranque con `public_audit_v2_concurrency_invalid`. La leen el worker y el coordinador; en Compose llegan con `:-1`.
Con 1 no cambia ningún comportamiento ni plazo.

## Reglas con el valor 2

- **Worker:** dos bucles de consumo, cada uno con su reclamación, latido, progreso y publicación. Pool PostgreSQL de
  2 conexiones. Si un bucle cae, se paran los dos.
- **Coordinador:** 2 slots. Decide después de leer la petición.
  - Compartida: observación de navegador V2 sin `performance`. Pueden coincidir dos.
  - Exclusiva: medición de rendimiento, sonda de red y cualquier petición V1 (V1 incluye Lighthouse). No coincide con
    ninguna otra ejecución.
  - Una exclusiva rechazada reserva el coordinador 2 s (se renueva en cada reintento): no entran compartidas nuevas y
    no puede quedarse sin turno.
- **Plazos:** la espera del slot cuenta dentro del análisis, así que se amplían: reintento ante «ocupado» de 150 s a
  435 s, plazo del procesador de 435 s a 870 s y plazo sin avance de 300 s a 735 s.

## Criterios de aceptación

1. Sin la variable, el coordinador rechaza la segunda petición al conectar y el worker procesa un análisis.
2. Con 2: dos observaciones coinciden y una tercera recibe «ocupado»; el rendimiento nunca coincide con nada; una
   medición en espera entra antes que las observaciones posteriores.
3. Con 2, las métricas de rendimiento de una página no empeoran respecto a 1 fuera de la dispersión entre pasadas.

## Antes de encenderlo en el VPS

Medir en el propio VPS memoria, CPU y procesos del coordinador (`mem_limit`, `cpus`, `pids_limit`): con 2 mantiene
dos clientes `docker` a la vez. Dos observaciones simultáneas reservan hasta dos navegadores de 1 CPU y 1 GiB.
