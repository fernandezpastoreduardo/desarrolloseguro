# Solicitar un análisis V2 y seguir su estado

> **Estado:** la solicitud y el seguimiento están implementados y **activados en producción desde el 2026-12-17**.
> Un análisis solicitado solo avanza si el consumidor del worker V2 está encendido (ver
> [consumidor de la cola](public-audit-v2-queue-consumer.md)); mientras tanto queda «En cola».
> Cuando avanza, lo ejecuta el procesador de red descrito en el
> [procesador determinista](public-audit-v2-deterministic-processor.md).

`/app/v2/` permite pedir el análisis de un dominio y ver una lista con el estado de cada
solicitud. No cambia el portal `/app/` ni la auditoría privada.

## Cómo se usa

1. Abre `/app/v2/` (también vale `/app/V2/`: la ruta no distingue mayúsculas) y busca la sección **Solicitar análisis**.
2. Escribe el dominio (por ejemplo `example.org`). Solo se analiza el dominio, no una ruta.
3. Marca la casilla de autorización y pulsa **Solicitar análisis**. Cualquier persona puede
   solicitar el análisis de cualquier dominio público; no hace falta cuenta.
4. Aparece una fila en **Análisis de esta sesión**. Se actualiza sola cada 5 segundos, hasta
   10 minutos. Si el seguimiento se detiene, **Reanudar seguimiento** lo retoma.

| Estado | Significado |
| --- | --- |
| En cola | La solicitud espera turno. Si ya había un análisis activo del dominio, verás ese mismo. |
| En curso | Se está analizando; la fila indica la etapa (captura, consentimiento, interpretación…). |
| Completado | El informe está publicado: **Abrir informe** lo muestra dentro de `/app/v2/`. |
| Terminado con cobertura parcial | Hay informe, pero algo esencial no pudo evaluarse. |
| Fallido | No se publicó informe; la fila explica el motivo en lenguaje llano. |

La lista vive solo en la página abierta: no se guarda nada en el navegador ni se usan cookies,
y se vacía al recargar. Los informes publicados siguen en el historial del dominio.

## Límites

- Se admiten como máximo 10 análisis esperando; el servicio responde «demasiados análisis en
  cola» cuando se llena. Solo hay un análisis activo por dominio.
- Los dominios registrados por demanda comparten con V1 el tope de 1000 dominios. Si se alcanza,
  la solicitud se rechaza con el mismo mensaje de capacidad.
- Un dominio dado de baja no admite análisis.
- Mientras la función esté apagada, el formulario responde «El análisis V2 todavía no está
  disponible».

## Operación

- La bandera `DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED` (`true` o `false`; en Compose de producción vale `true` por defecto desde el 2026-12-17; sin la variable, la API arranca con `false`)
  activa las dos rutas de la API, independientemente de la bandera de lectura. Cualquier otro
  valor impide arrancar la API. Compose de producción la deja encendida desde el 2026-12-17; para apagarla, fija `false` y redespliega. **Solo debe encenderse
  junto con `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true`**: sin consumidor activo, los trabajos no
  avanzan y la cola se llena. Ambas activaciones fueron decididas por el desarrollador desde el 2026-12-17.
- Rutas, bajo `/api/desarrollo-seguro/v1/public-audit-v2/`:
  `POST domains/:hostname/analysis-requests` y `GET domains/:hostname/jobs/:jobId`.
- El rol de base de datos de la API puede encolar y leer el estado; no puede reclamar,
  actualizar, fallar ni publicar trabajos.
- La migración 094 hace que un dominio pedido por primera vez desde V2 se registre con el
  perfil que ya entiende `/app/`. Sin ella, ese dominio daba error en la consulta de `/app/`.

## Cómo probarlo en local

`pnpm test:postgres` levanta el recorrido completo contra un PostgreSQL aislado (encolar,
estados, permisos y regresión de `/app/`). Las pruebas de navegador de `/app/v2/`
(`pnpm --filter @desarrolloseguro/web test:e2e`) simulan la API y recorren formulario,
estados y enlace al informe.
