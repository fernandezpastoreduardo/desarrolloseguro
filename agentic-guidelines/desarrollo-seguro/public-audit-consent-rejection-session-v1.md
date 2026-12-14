# Sesión de captura pública y elección de rechazo v1

Este contrato documenta el primer recorrido de rechazo `before_consent →
rejected`. La rama de aceptación sobre la misma sesión se añade en
[`public-audit-capture-session-acceptance-v1.md`](public-audit-capture-session-acceptance-v1.md);
la retirada y su persistencia tras recarga siguen pendientes.

## Alcance del incremento T08-I.3.4

Mantener un único proceso Docker interactivo y un contexto Chromium público
durante la captura `before_consent`, la inspección visual opcional por Luna y
una elección de rechazo explícita. El primer recorrido cubre solamente
`before_consent → rejected`; aceptación, gestión granular y retirada requieren
contratos posteriores. No conecta todavía la cola productiva, persistencia,
API ni UI. No modifica el runtime privado, el proceso de captura one-shot ni
sus contratos.

## Responsabilidades y red

- El runtime público es dueño del Docker CLI, del proceso de captura, el proxy
  y la red interna por análisis. El browser solo comparte la red interna con
  el proxy fijo. El proceso Worker permanece fuera de esa red y llama a Luna
  mediante su cliente existente.
- El proceso browser no recibe API keys, variables heredadas, volúmenes,
  sockets del host ni instrucciones libres. Solo acepta el protocolo de sesión
  tipado sobre stdin/stdout del mismo CLI interactivo.
- Reutilizar la navegación, el gate, la captura visual y el árbol semántico
  públicos existentes. El observador CDP conserva una cronología viva entre
  fases y etiqueta las peticiones del click como `rejected`.
- Imagen, árbol, etiquetas e interpretación viven solo en memoria del Worker y
  del browser durante esta sesión. No se registran, persisten ni incluyen en
  `PublicAuditRunV1`, respuesta pública ni informe. Errores devueltos son
  categorías estables sin URL, texto de página ni datos de red.

## Protocolo duplex de sesión

Cada línea es un objeto JSON UTF-8 exacto y está correlacionada con la versión
del protocolo, `requestId` del análisis y `turnId` monotónico de la sesión.
El proceso acepta hasta 16 frames y 16 MiB agregados de salida; cada mensaje
entrante no supera 4 KiB y cada frame saliente 1 MiB. Se aplican los timeouts
duplex existentes y se cierra ante framing inválido, mensaje fuera de orden,
correlación incorrecta o cuota excedida.

1. Worker → browser: `start` con el request de hostname normalizado existente.
2. Browser → Worker: `snapshot` de `before_consent`, con un `snapshotId`
   aleatorio de esa sesión, captura saneada actual y resumen de navegación.
3. Worker valida el snapshot y, si el flujo existente pide inspección, llama a
   Luna fuera de Docker usando solo esa captura y el árbol filtrado.
4. Worker puede enviar como máximo un `reject` con `requestId`, `turnId`,
   `snapshotId` y la selección exacta `{ intent, role, label, nodeIndex }`.
   Solo se permite `reject_all` o `reject_optional`; quedan prohibidos URL,
   selector, código, herramienta, fase elegida por Luna, texto libre y
   argumentos adicionales.
5. Browser relee la captura de accesibilidad en la misma página. Solo actúa si
   `snapshotId` sigue siendo el actual, el índice corresponde al mismo rol y
   etiqueta exactos, el control aparece una sola vez, es visible y está
   habilitado, y el intent es de rechazo. Rechaza índice obsoleto, control
   ambiguo, oculto, deshabilitado o de otro intent. Ejecuta un solo click
   accesible; nunca usa `evaluate`, JavaScript generado por modelo o navegación
   a URL del modelo.
6. Browser cambia la fase CDP a `rejected`, captura el resultado saneado y
   responde con estado categórico `applied`, `not_applied` o `uncertain`, una
   causa allowlisted y la observación de esa fase. La captura posterior al
   click no demuestra por sí sola que el rechazo se haya respetado: esa
   conclusión requiere evidencia de estado y se conserva como `unknown` si no
   puede verificarse.
7. El Worker drena y valida el resultado terminal antes de `close`. Ante éxito,
   error o cancelación, el caller cierra/termina el CLI y el runtime ejecuta en
   `finally` `docker rm --force` del capturador, elimina el proxy y la red del
   análisis. Cleanup fallido bloquea cualquier resultado publicable.

## Política de autorización del click

- La interpretación visual es no confiable y no concede permiso para actuar.
- Un módulo determinista del Worker autoriza un único control solo si existe
  exactamente una opción de rechazo con `certainty: confirmed`, coincide
  exactamente con el snapshot validado y no existe otra opción confirmada de
  rechazo que vuelva ambigua la decisión. Si Luna cae, propone candidato o
  incertidumbre, no propone rechazo, o hay cero/varios controles aptos, no hay
  click y la cobertura queda incompleta con causa concreta.
- Una acción recibida como `applied` confirma solo que se ejecutó el control.
  No registra automáticamente `consentStates.rejected = observed` ni un
  hallazgo legal. El verificador de estado contrastará evidencia por separado.
- Se conserva el gate público exact-host/proxy y su bloqueo de cuerpos,
  credenciales, métodos distintos de lectura y destinos privados. Un click no
  habilita formularios, altas, pagos, mensajes, borrados ni otra acción
  destructiva. No se introduce datos de persona ni se envía un formulario real.

## Aceptación TDD por módulos e integración

1. Parser estricto prueba claves/versiones/fases/correlación exactas, orden de
   mensajes, snapshot vigente, límites, frame repetido y códigos terminales.
2. Política pura autoriza solo un `reject_all`/`reject_optional` confirmado y
   ligado al nodo exacto. Pruebas demuestran cero clicks ante certeza menor,
   duplicidad, contradicción, intent distinto, error de Luna o cancelación.
3. Chromium local con fixture HTTPS/CMP sintética produce snapshot inicial,
   mantiene la misma página/contexto, revalida el nodo y ejecuta a lo sumo un
   click. Casos oculto, obsoleto, repetido, deshabilitado y ambiguo terminan sin
   click ni falsos estados.
4. El fixture registra la cronología de red antes y después; se comprueba que
   el observador sigue activo y marca la fase correcta. No se incluyen bytes de
   cookies, storage, cuerpos ni secretos en la salida.
5. La orquestación fake demuestra `start → snapshot → Luna fuera del contenedor
   → reject → resultado → close`, límites de memoria y timeout, e inyección de
   fallos en navegador, modelo, transporte y cleanup.
6. El gate Docker local comprueba Chromium solo en la red `internal`, acceso al
   fixture por el proxy, bloqueo de egress directo/SSRF y limpieza exacta de
   recursos conservando el sentinel. Auditoría privada, coordinador, rutas y
   datos históricos permanecen sin cambio funcional.
7. Worker, typecheck, lint, build, integración, cobertura/Sonar local y
   documentación humana en `doc/` pasan antes de cerrar este incremento. No
   hacer push/deploy ni afirmar una prueba de producción en esta tarea.

## Límites

Este incremento no acredita consentimiento legalmente válido, cumplimiento,
respeto posterior al rechazo ni nota. No cubre aceptación, toggles, retirada,
captura/custodia de tráfico bruto, job productivo, persistencia ni reporte. La
salida sigue siendo un artefacto parcial efímero para orquestación interna.
