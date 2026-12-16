# Consulta de auditorías públicas V2

`/app/v2/` es la nueva vista para consultar el historial público de un dominio
y abrir un informe V2 ya publicado. La consulta es de solo lectura y no modifica
la vista `/app/` actual. La solicitud de análisis se describe aparte en
[public-audit-v2-admission.md](public-audit-v2-admission.md).

La vista comparte la navegación principal y el pie de página del resto del
sitio. Desde el menú puedes volver a Inicio o abrir Actualidad, Metodología,
Privacidad y alcance o Sello e informes; el pie enlaza la explicación del
servicio y la política de privacidad.

## Uso

Desde el portal `/app/`, selecciona **Consultar informes V2 publicados** para
abrir la vista de solo lectura. También puedes abrir `/app/v2/` directamente.
Escribe un dominio público y selecciona **Consultar historial**. Esta consulta
no inicia una auditoría; para pedir una, usa la sección **Solicitar análisis**. Si aún no hay informes V2 publicados, la página lo indica. Cada
resultado muestra su fecha, estado y nota cuando esta puede evaluarse. Al abrir
un resultado se presenta el resumen, la cronología, los estados de
consentimiento, hallazgos, observaciones sobre datos y receptores, fuentes,
cobertura y límites. No se muestran tráfico bruto, cookies completas ni
secretos.

La evaluación ética no es una certificación. Los informes incompletos conservan
su estado y los motivos de cobertura; una puntuación no evaluable no se
convierte en una cifra.

## API y despliegue

La API ofrece solo estas lecturas bajo el prefijo actual:

- `GET /api/desarrollo-seguro/v1/public-audit-v2/domains/:hostname/history`
  devuelve hasta 12 informes V2 del dominio.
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
