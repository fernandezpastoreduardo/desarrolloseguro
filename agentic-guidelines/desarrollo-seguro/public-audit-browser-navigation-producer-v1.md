# Productor de navegación de auditoría pública v1

## Alcance del incremento T08-G.1

Añadir un productor pequeño que conecta una página Playwright ya creada con el
interceptor CDP público y ejecuta la primera navegación controlada. No crea el
navegador, contenedor, contexto, proxy, broker ni red Docker; no compone
`PublicAuditRunV1`, no maneja consentimiento, no ejecuta acciones de página y no
se conecta a jobs, API, persistencia, Luna ni runtime compartido. La topología
de red de T04/T08 y el entrypoint que referencian los argumentos del contenedor
siguen siendo contratos aparte.

## Precondiciones y límites

- El llamador entrega una página de contexto nuevo, aislado y sin datos del
  usuario, un CDP session exclusivo de esa página y un request gate explícito.
  El llamador es responsable de que Chromium solo pueda llegar al broker/proxy
  autorizado. La clase no convierte un contexto con red directa en seguro.
- La única navegación que inicia el productor es
  `https://{hostname}/`, con `hostname` normalizado, sin puerto, path, query,
  credenciales, cabeceras ni opciones de navegación aportadas por la página.
  Chromium puede seguir redirects HTTP; el gate se ejecuta en cada request y el
  resultado registra destinos como hostname saneado. El host final se obtiene
  únicamente de la URL final del navegador y nunca se devuelve path/query.
- Espera `domcontentloaded` con un máximo de 15 segundos. Luego observa una
  ventana fija de 1 segundo para recoger actividad asíncrona inmediata y
  snapshots de requests pendientes. No espera `networkidle`, que puede no
  alcanzarse en sitios con conexiones persistentes. Cobertura posterior a esa
  ventana no se declara.
- El resultado es una observación técnica `complete|incomplete|failed`, no el
  estado del análisis ni una nota. Solo contiene status/cause allowlisted,
  hostname solicitado/final y timeline saneada. Nunca contiene URL completa,
  HTML, body, valores de cabeceras/cookies/storage, texto de página ni stack.
- Una navegación fallida informa una causa allowlist: `capture_tls_failed`,
  `capture_proxy_tunnel_failed`, `capture_dns_failed`,
  `capture_network_failed` o `capture_navigation_failed` si no puede
  clasificarse con seguridad. Una timeline incompleta usa
  `capture_observation_incomplete`; error del protocolo CDP,
  `capture_protocol_failed`; y fallo al cerrar interceptor o session,
  `capture_cleanup_failed`. Nunca se propaga el mensaje ni la URL de la
  excepción. No se convierte error en observación vacía completa.
- El productor es dueño del interceptor y CDP session y los cierra siempre.
  La página y su contexto pertenecen al llamador, que debe cerrarlos después.
  No agrega datos de tráfico bruto a stdout, logs o salida.
- No se modifican los ejecutores legacy, coordinator compartido, auditoría
  privada, contratos de informes/API, reglas de certificación o scheduler.
  No se añaden dependencias.

## Aceptación TDD

1. Tests unitarios verifican normalización y validación del hostname, URL de
   destino exacta, orden interceptor→navegación→snapshot→cleanup y causas
   categóricas ante navegación, ausencia de respuesta, timeout, protocolo y
   cleanup. Un `goto` sin respuesta no puede quedar como completo.
2. Tests aseguran que final hostname/timeline solo exponen proyecciones
   saneadas; canaries en path, query, body, cookies y headers no aparecen en
   respuesta, stderr ni logs.
3. Fixture HTTPS real en Chromium comprueba navegación inicial, redirects
   observados, replay de respuesta, espera acotada y gate efectivo que permite
   solo el origen esperado y bloquea un host/puerto alternativo.
4. Import graph confirma que el módulo no importa navegador, observer, gates,
   IPC ni tipos legacy privados.
5. Suite worker, laboratorio y typecheck/lint pasan antes de continuar con el
   entrypoint o el runtime. Esta pieza no acredita aún aislamiento de egress ni
   un recorrido completo de producción.
6. Si una navegación ya fallida o expirada también tiene cleanup CDP fallido,
   se informa `capture_cleanup_failed`; nunca se oculta la limpieza no verificada
   bajo una causa de navegación.

## Causa de red del navegador (2026-12-26)

Norma 23. Los códigos `capture_*` agrupan varios errores `net::` y no cambian (son parte del protocolo). La causa
concreta se conserva aparte, como categoría cerrada de `public-audit-browser-network-failure.ts`
(`network_changed`, `internet_disconnected`, `address_unreachable`, `dns_failed`, `proxy_failed`,
`network_suspended`, `network_access_denied`, `connection_refused`, `connection_reset`, `connection_closed`, `connection_timed_out`, `empty_response`,
`tls_failed`, `blocked`, `aborted`, `other`). Se entrega solo al llamador interno por `onNetworkFailure`
(productor, runner de captura y navegador de sesión). No viaja en el resultado, el protocolo ni los logs, y nunca
contiene mensaje, URL ni host. Los ejecutores V1 todavía no la escriben en ningún registro.
