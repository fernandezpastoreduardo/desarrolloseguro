# Preparación de la UI en LAB-04

## Alcance

Evitar que el runner Chromium inicie la visita del portal antes de que el
contenedor web de la composición aislada esté saludable. El corte también debe
conservar diagnóstico seguro si el runner no llega a arrancar.

## Evidencia que motiva el cambio

En CI #727 todos los gates salvo la etapa final pasaron. LAB-04 inició el
contenedor web y, menos de dos segundos después, el runner falló antes de registrar
un job sintético. En ese momento `docker compose ps` aún mostraba la web en estado
`health: starting`. La repetición local del mismo recorrido pasó. Esto apunta a una
condición de carrera de disponibilidad de la UI; se añade una barrera verificable
antes de ejecutar el navegador.

## Comportamiento

- Después de iniciar la composición y antes de arrancar el contenedor Chromium,
  esperar a que `development-security-web` esté saludable, con un timeout acotado.
- Si la web no llega a estar saludable, fallar el laboratorio con servicio y estado
  de healthcheck, y limpiar únicamente los recursos etiquetados de esa corrida.
- Si el runner falla, registrar si su contenedor llegó a crearse y su estado,
  código de salida y marca de OOM. No registrar URL, contenido, cabeceras, cookies,
  payloads ni hostname de destino.
- Mantener sin cambios el recorrido: solicitud, fallo técnico deliberado,
  reintento, ejecución, persistencia y presentación de informe; no se modifican
  criterios, contratos ni comportamiento del producto.

## Criterios de aceptación

1. Una prueba de contrato garantiza que la espera de healthcheck ocurre antes del
   arranque del runner Chromium.
2. La prueba garantiza que el diagnóstico del runner solo incluye campos
   allowlisted y trata por separado el caso de un contenedor aún no creado.
3. Los contratos del laboratorio, LAB-04 completo, la suite local de calidad,
   Playwright, SonarQube y Lighthouse deben pasar antes de CI.
4. CI en la rama y CI de `main` deben pasar. El deploy permanece bloqueado si falla
   cualquier etapa.
