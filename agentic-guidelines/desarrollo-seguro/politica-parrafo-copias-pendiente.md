# Párrafo de copias de seguridad para la política de privacidad (preparado, NO publicado)

Origen: dictamen 48, punto 2.3 (aprobado). La política actual (`desarrollo-seguro/politica-de-privacidad.html`) no dice nada de
copias de seguridad: solo trata informes (90 días), cookies y logs de Nginx.

## Condición de publicación

No se inserta en la página hasta que estén instaladas en producción las dos piezas que el párrafo afirma:

1. Reaplicación de supresiones al restaurar (`scripts/ops/suppression-registry.sh` y `db-backup-restore.sh`, rama `mac/copias-supresiones`).
2. Límite máximo documentado de la última copia verificada (`mac/copias-30d`).

## Texto aprobado (literal, sin cambios)

«Conservamos copias de seguridad cifradas durante un máximo ordinario de 30 días. Si suprimimos un dato de la base activa, puede permanecer temporalmente en copias de seguridad aisladas hasta que caduquen. Estas copias solo se utilizan para recuperar el servicio y, si se restaura una copia, volvemos a aplicar las supresiones registradas antes de reanudar la operación. La última copia verificada puede conservarse excepcionalmente durante el tiempo estrictamente necesario para disponer de otra copia válida, con un límite máximo documentado.»

## Dónde va

En la sección «04 · ALMACENAMIENTO Y CONSERVACIÓN» (`id="privacy-storage-title"`), como párrafo `<p>` propio justo después del párrafo de los
logs de Nginx. Al insertarlo, actualizar a la vez los tests y fixtures de la página legal (norma 31 de `AGENTS.md`).
