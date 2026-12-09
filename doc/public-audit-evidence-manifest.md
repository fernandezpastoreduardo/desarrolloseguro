# Manifiesto de evidencia original de auditorías públicas

El contrato `public-audit-evidence-manifest-v1` representa metadatos de
integridad para artefactos originales asociados a una ejecución: referencia
UUID opaca, hash SHA-256, longitud, instante de captura, fase de consentimiento,
versiones de formato y colector, y vencimiento a 30 días exactos en UTC.

El parser valida estrictamente el esquema, reconstruye solo los campos
permitidos y no acepta rutas, ubicaciones de almacenamiento, contenido,
secretos ni propiedades adicionales. El manifiesto no contiene los bytes del
artefacto.

Este incremento solo aporta el contrato. Todavía no captura ni almacena cuerpos,
no elige backend ni define permisos físicos de acceso. Se decidió retener de
forma selectiva cuerpos que respalden hallazgos, excluir archivos subidos y
credenciales, y no enviar formularios. Aún faltan los tipos y tamaños máximos
concretos, el almacén, la identidad/ACL humana y la prueba de borrado a 30 días.
La retención del original se mantendrá separada de la de los informes históricos.

El inventario confirmó que producción configura PostgreSQL y worker, sin
almacén de objetos de evidencia. PostgreSQL aplica al historial una ventana
mínima de 90 días, mientras que los originales deben borrarse a los 30 días; el
resumen privado de auditoría no contiene tráfico ni concede acceso a personal.
No se ha elegido el backend de custodia ni se guarda ningún cuerpo.
