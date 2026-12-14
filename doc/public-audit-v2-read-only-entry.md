# Consulta de auditorías públicas V2

`/app/v2/` es la nueva vista para consultar el historial público de un dominio
y abrir un informe V2 ya publicado. Esta primera entrega es solo de lectura:
no envía solicitudes de análisis ni modifica la vista `/app/` actual.

La vista comparte la navegación principal y el pie de página del resto del
sitio. Desde el menú puedes volver a Inicio o abrir Actualidad, Metodología,
Privacidad y alcance o Sello e informes; el pie enlaza la explicación del
servicio y la política de privacidad.

## Uso

Desde el portal `/app/`, selecciona **Consultar informes V2 publicados** para
abrir la vista de solo lectura. También puedes abrir `/app/v2/` directamente.
Escribe un dominio público y selecciona **Consultar historial**. Esta consulta
no inicia una auditoría. Si aún no hay informes V2 publicados, la página lo indica. Cada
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
no contiene rutas de admisión, escritura o ejecución. La base concede al rol de
API únicamente ejecución de las funciones de lectura; la publicación y la
admisión permanecen fuera de esta entrega.

La presencia de la pantalla no implica que existan informes nuevos: la
conexión de la captura y el worker que los generan es una entrega posterior.
