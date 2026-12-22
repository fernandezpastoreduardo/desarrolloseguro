# Consulta de auditorías públicas V2

`/app/v2/?view=history` es la vista para consultar el historial público de un dominio
y abrir un informe V2 ya publicado. La consulta es de solo lectura y no modifica
la vista `/app/` actual. La solicitud de análisis se describe aparte en
[public-audit-v2-admission.md](public-audit-v2-admission.md).

La vista comparte la navegación principal y el pie de página del resto del
sitio (una sola cabecera y un solo pie en todas las vistas V2).

## Uso

La consulta es la vista **Consultar historial**, con su propio título («Consulta el historial de una web»).
Puedes llegar de tres maneras:

- desde la vista de solicitud (`/app/v2/`), con el enlace **Consultar informes anteriores**, que abre
  `/app/v2/?view=history`;
- desde el portal `/app/`, con **Consultar informes V2 publicados**;
- directamente con la dirección de un dominio, `/app/v2/?audit-host=<dominio>`, que se puede guardar o compartir.

Escribe un dominio público y pulsa **Buscar informes**. La consulta no inicia ninguna auditoría; para pedir una,
usa **Solicitar un análisis nuevo**. La lista muestra hasta 12 informes, del más reciente al más antiguo, cada
uno con su fecha y hora (de Madrid), un estado llano («Completado» o «Terminado con partes sin comprobar») y la
«Evaluación global: N de 100» o «Sin nota · no se pudo comprobar lo suficiente». Si el dominio no tiene informes,
se explica y se ofrece **Solicitar análisis**.

Al abrir un resultado se presenta el informe, organizado en bloques: veredicto, incumplimientos legales
acreditados, normativa y procedimiento, pendiente de confirmar, recorrido del consentimiento, qué guarda el
navegador, datos y destinatarios, interés legítimo, seguridad de la conexión, cobertura, cómo se hizo y
fuentes. El informe no tiene índice ni enlaces internos, y el detalle técnico va en plegables cerrados.
**Volver al historial de <dominio>** regresa a la lista. No se muestran tráfico bruto, cookies completas ni
secretos. Cómo leer cada vista y cada bloque está en
[public-audit-v2-report-view.md](public-audit-v2-report-view.md).

La evaluación global no es una certificación. Los informes incompletos conservan su estado y los motivos de
cobertura; una puntuación no evaluable no se convierte en una cifra.

## API y despliegue

La API ofrece solo estas lecturas bajo el prefijo actual:

- `GET /api/desarrollo-seguro/v1/public-audit-v2/domains/:hostname/history`
  devuelve hasta 12 informes V2 del dominio. Cada entrada indica con `methodology`
  el método de su nota: `current` si el informe tiene la nota V3 (la nota mostrada
  es la V3) o `previous` si solo tiene la nota V2 de una versión anterior.
- `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/:reportId` devuelve
  un informe V2 publicado y validado.

`DS_PUBLIC_AUDIT_V2_READ_ENABLED` controla este módulo de lectura; acepta solo
`true` o `false`. Compose de producción lo habilita por defecto. El controlador
no contiene rutas de admisión, escritura o ejecución: la admisión vive en un
controlador y una bandera separados. La publicación sigue fuera del rol de API.

La presencia de la pantalla no implica que existan informes nuevos. Un informe V2 aparece en
el historial solo después de que el worker V2 lo publique, lo que requiere encender el
consumidor (ver [consulta y solicitud](public-audit-v2-admission.md) y
[consumidor de la cola](public-audit-v2-queue-consumer.md)). Un dominio sin informes muestra
un historial vacío.
