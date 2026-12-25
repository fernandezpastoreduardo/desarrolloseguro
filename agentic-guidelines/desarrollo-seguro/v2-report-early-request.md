# Petición adelantada del informe V2

**Problema.** En móvil lento el texto principal del informe tardaba 2,7 s: los datos se pedían después de descargar y ejecutar el paquete de entrada. Lighthouse quedaba en 95–96 y bloqueaba despliegues.

**Reglas.**

1. En `/app/v2/?audit-report=<uuid>` el guion de arranque pide el informe en paralelo con los paquetes, con las mismas opciones que el cliente (`GET`, sin credenciales ni caché).
2. Solo se adelanta con un identificador UUID válido. En las demás vistas no se pide nada.
3. El cliente recoge esa respuesta una sola vez y solo si la ruta coincide. Un fallo de red o un reintento hacen la petición normal.
4. La validación del informe y el tratamiento de errores no cambian: la respuesta adelantada pasa por el mismo camino.

**Aceptación.** Pruebas de `boot-script.spec.ts` y `public-audit-v2-api.spec.ts`; ninguna petición duplicada en la carga normal; Lighthouse móvil del informe no baja de 96 en ninguna pasada.
