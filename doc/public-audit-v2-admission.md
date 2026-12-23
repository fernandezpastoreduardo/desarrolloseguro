# Solicitar un análisis V2 y seguir su estado

> **Estado:** la solicitud y el seguimiento están implementados y **activados en producción desde el 2026-12-17**.
> Un análisis solicitado solo avanza si el consumidor del worker V2 está encendido (ver
> [consumidor de la cola](public-audit-v2-queue-consumer.md)); mientras tanto queda «En cola».
> Cuando avanza, lo ejecuta el procesador de red descrito en el
> [procesador determinista](public-audit-v2-deterministic-processor.md).

`/app/v2/` es la vista **Solicitar análisis**: permite pedir el análisis de un dominio y, al admitirse, abre la
vista de progreso, que tiene su propia dirección. No cambia el portal `/app/` ni la auditoría privada. Cómo se
ven y se leen las cuatro vistas (solicitar, progreso, informe e historial) está en
[public-audit-v2-report-view.md](public-audit-v2-report-view.md).

## Cómo se usa

1. Abre `/app/v2/` (también vale `/app/V2/`: la ruta no distingue mayúsculas). Es la vista **Solicitar análisis**,
   con el título «Mira qué hace una web con tus datos» y tres pasos que explican qué ocurre.
2. Escribe el dominio (por ejemplo `example.org`). Solo se analiza el dominio, no una ruta.
3. Pulsa **Solicitar análisis** o pulsa Enter en el campo del dominio. El análisis se lanza directamente,
   sin casillas ni confirmaciones (la casilla de autorización se retiró). Cualquier persona puede solicitar el análisis de cualquier dominio
   público; no hace falta cuenta.
4. Se abre la vista de progreso, con su propia dirección:
   `/app/v2/?audit-job=<id>&audit-host=<dominio>`. Puedes guardar o compartir el enlace y recargar la
   página: el seguimiento se reanuda con el mismo identificador. Se actualiza sola: empieza consultando cada
   5 segundos y, mientras nada cambia, espacia las consultas hasta 20 segundos; en cuanto cambia el paso o el
   estado vuelve a los 5. El seguimiento automático dura hasta 10 minutos; si se detiene,
   **Seguir comprobando** lo retoma. Cuando el análisis termina, bien o mal, deja de consultar.

La vista muestra los siete pasos del análisis en una «pantalla» oscura (en tema claro y oscuro) y, al lado,
qué se está comprobando ahora. Los pasos anteriores al actual figuran como **Superado**: solo indica que
terminaron, su resultado se verá en el informe. No hay porcentajes ni tiempos estimados.

| Estado del paso | Significado |
| --- | --- |
| Superado | El paso terminó; su resultado se verá en el informe. |
| En curso | Se está haciendo ahora. |
| Incompleto | Se comprobó una parte; el informe lo indicará. |
| No disponible | La web no lo permitió; el informe lo indicará como no comprobado. |
| No se completó | El paso se interrumpió. |
| Pendiente | Todavía no ha empezado. |

| Estado del análisis | Qué ves |
| --- | --- |
| En cola | «Esperando turno». Puedes cerrar la pestaña y volver con el mismo enlace. |
| Analizando | Los pasos avanzan y se indica la hora de inicio y el tiempo transcurrido. |
| Terminado / Terminado con partes sin comprobar | El informe se abre automáticamente sin recargar la página. |
| No se pudo terminar | La vista de error, que sustituye a la de progreso (ver abajo). No hay informe. |

### Si el análisis no se puede terminar

La vista dice que no se ha podido terminar el análisis del dominio y que la persona no ha hecho nada mal, y
dibuja el recorrido de los siete pasos como una línea (horizontal en escritorio, vertical en móvil): continua
en los pasos **Superado**, cortada en el paso donde **Aquí se paró** y discontinua en los que **No llegó a
hacerse**. Si no quedó registrado el paso, todos figuran **Sin información**. Debajo se explica qué significa,
sin atribuir una causa que no se conoce, y se indican las horas de inicio y fin. No se muestran códigos
internos ni el identificador del trabajo.

- **Reintentar** pide un análisis nuevo del mismo dominio y abre su progreso (si ya hay uno activo, abre ese).
  Mientras se envía indica «Reintentando…» y no admite un segundo envío. Si no se admite, el motivo aparece
  junto al botón y se puede repetir. Nunca se reintenta solo.
- **Volver** lleva a **Solicitar análisis**.
- **Consultar historial** abre los informes anteriores del dominio.

Los textos de esta vista son provisionales, pendientes de revisión jurídica.

Si el enlace no contiene un identificador y un dominio válidos, la vista lo dice y ofrece volver a
**Solicitar análisis**, sin consultar nada al servicio. Un lector de pantalla recibe un aviso cortés solo
cuando cambian el paso o el estado, nunca en cada actualización. El paso actual lleva `aria-current="step"`
y, con «reducir movimiento», se quita la animación.

No se guarda nada en el navegador ni se usan cookies: el estado vive solo en la dirección y en la página abierta.
Al abrirse el informe, el foco pasa a su título y el lector de pantalla anuncia que ha terminado. La dirección del informe sustituye a la del progreso en el historial; **Atrás** no vuelve al análisis terminado. Si no se puede cargar, se muestra un error. Una apertura manual (desde el historial o con un enlace) no mueve el foco ni anuncia nada.

## Límites

- Se admiten como máximo 10 análisis esperando; el servicio responde «demasiados análisis en
  cola» cuando se llena. Solo hay un análisis activo por dominio.
- Los dominios registrados por demanda comparten con V1 el tope de 1000 dominios. Si se alcanza,
  la solicitud se rechaza con el mismo mensaje de capacidad.
- Un dominio dado de baja no admite análisis.
- Mientras la función esté apagada, el formulario responde «El análisis V2 todavía no está
  disponible».
- El formulario ya no pide confirmación de autorización. La API mantiene el campo `authorized: true`
  en el cuerpo de la petición como constante del protocolo; el cliente web lo envía siempre.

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
estados y enlace al informe, y `e2e/public-audit-v2-journey.spec.ts` recorre el camino completo (solicitar,
progreso, apertura automática del informe, historial e informe) en tema claro y oscuro y con «reducir movimiento».
