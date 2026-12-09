# Manifiesto de evidencia original de auditorías públicas

El contrato `public-audit-evidence-manifest-v1` representa metadatos de
integridad para artefactos originales asociados a una ejecución: referencia
UUID opaca, hash SHA-256, longitud, instante de captura, fase de consentimiento,
versiones de formato y colector, y vencimiento a 30 días exactos en UTC.

El parser valida estrictamente el esquema, reconstruye solo los campos
permitidos y no acepta rutas, ubicaciones de almacenamiento, contenido,
secretos ni propiedades adicionales. El manifiesto no contiene los bytes del
artefacto.

El contrato no captura ni almacena cuerpos. La custodia prevista usa un volumen
cifrado dedicado del host; cada artefacto tendrá un máximo de 1 MiB y cada run
un máximo de 16 MiB. El acceso humano queda reservado al grupo Linux
`ds-audit-evidence-readers` mediante una herramienta auditada, sin API pública
ni acceso para Luna. Los originales vencen a los 30 días, independientemente de
la retención del informe.

El catálogo previsto admite cuerpos HTTP de petición/respuesta, frames de texto
WebSocket y payloads Beacon que respalden directamente un hallazgo. Cookies,
valores de almacenamiento, cabeceras secretas, formularios con datos reales y
ficheros subidos se excluyen. Un detector local conservador reduce a
metadata/huella lo que parezca contener credenciales o datos personales; un
resultado limpio no demuestra que el contenido esté libre de esos datos.

El worker ya implementa una política pura de admisión y un adaptador local de
archivos que valida hash/longitud, guarda atómicamente bajo UUID y reconstruye
la cuota de 16 MiB por run. El adaptador puede purgar objetos íntegros al
alcanzar su vencimiento exacto de 30 días y verifica su desaparición. El
adaptador no programa la purga, solo acepta llamadas serializadas dentro de
una instancia, y no está conectado al recorrido de auditoría ni a producción.
Directorios y ficheros usan permisos `0700/0600` para impedir lecturas directas
del grupo humano. Se ha probado sobre directorios temporales locales no
cifrados. Todavía no hay captura o custodia activa, ni se ha verificado el
volumen cifrado o la herramienta auditada de Operaciones. El informe y su
historial no cambian al expirar un original.

El inventario confirmó que producción configura PostgreSQL y worker, sin
almacén de objetos de evidencia. PostgreSQL aplica al historial una ventana
mínima de 90 días, mientras que los originales deben borrarse a los 30 días; el
resumen privado de auditoría no contiene tráfico ni concede acceso a personal.
La implementación del volumen, la cuota atómica, el canal local de escritura,
la herramienta de lectura, la auditoría de accesos y la ejecución periódica de
la purga en el host siguen pendientes. El borrado verificado solo se ha probado
en el adaptador local.
