# Runtime fixture/proxy sintético del executor V2

## Objetivo y límites

Definir procesos V2 dedicados para servir la interfaz local de rechazo de
consentimiento y limitar el único túnel TLS del LAB. Estos módulos no ejecutan
Docker, no construyen imágenes, no conectan el bridge, no acceden a dominios
públicos y no envían formularios fuera del fixture. No modifican el smoke V1,
la auditoría privada ni las decisiones de certificación.

El fixture solo sirve dos rutas HTTP(S) de esta ejecución. El proxy solo puede
abrir un `CONNECT` HTTPS al fixture de la misma ejecución. Los módulos de
proceso se empaquetarán más adelante en el contexto de imagen curado V2; hasta
entonces no son ejecutables por el runner Docker.

## Fixture HTTPS

- La identidad es UUID v4 canónico en minúsculas; el host es exactamente
  `scan-${runId}.example.net`. Escucha únicamente en `0.0.0.0:8443` dentro del
  container. TLS exige TLS 1.2 o posterior, hostname/SNI exacto y CA normal.
- El entrypoint lee exclusivamente el certificado y clave montados en
  `/run/public-audit-lab/leaf.pem` y `/run/public-audit-lab/leaf.key`, con
  `DS_LAB_RUN_ID`, `DS_LAB_HOSTNAME` y esos dos paths exactos. No genera claves,
  no lee paths alternativos y no registra valores de requests ni errores raw.
- `GET` o `HEAD /executor-v2/consent` devuelve una página accesible, un control
  semántico `<button type="submit">Reject all</button>` dentro de un formulario
  `GET` al path exacto `/executor-v2/consent/reject`, sin scripts, URLs
  externas, campos de entrada ni `Set-Cookie`.
- Solo `GET /executor-v2/consent/reject` sin query produce una página de
  confirmación y exactamente
  `lab-consent=reject; Path=/executor-v2; Secure; HttpOnly; SameSite=Lax`.
  `HEAD` no debe emitir cookie; métodos de escritura reciben 405 sin mutación.
- Se rechaza un Host distinto, SNI distinto, query no permitida y cualquier
  ruta no incluida. Las respuestas de error son estáticas, sin reflejar
  headers, rutas o contenido del cliente.

## Proxy HTTP CONNECT

- El hostname permitido es solo `scan-${runId}.example.net`, puerto 443. La
  única dirección upstream es el alias Docker fijo
  `public-audit-v2-fixture:8443`; no se resuelve ni se acepta un host del
  request como upstream.
- Escucha exactamente en el `DS_LAB_PROXY_HOST` IPv4 estático asignado a la
  membresía browser del proxy y puerto 3128. El host debe pertenecer al pool
  `10.240.0.0/12`; se rechazan unspecified, loopback y cualquier valor fuera
  del pool.
- Solo se acepta `CONNECT` con authority canónica exacta
  `scan-${runId}.example.net:443`, sin bytes iniciales extra. Los demás métodos,
  autoridades, hosts o puertos se cierran con una respuesta denegada fija sin
  abrir socket upstream. No se conserva ni registra request, URL, headers ni
  errores de red.
- El stream upstream se conecta solo a `public-audit-v2-fixture:8443`; errores
  cierran ambos extremos sin imprimir valores raw. El proxy no implementa HTTP
  forwarding ordinario ni egress alternativo.

## Contratos y validación

- Contratos prueban rutas, verbos, HTML/formulario, cookie exacta, Host/SNI,
  query, default-deny, DNS/upstream fijado y autoridad/puerto CONNECT.
- Los contratos de proxy inyectan server y `connect` para demostrar que ningún
  rechazo abre conexiones; los del fixture inyectan el factory HTTPS para
  verificar options TLS, callbacks SNI y respuestas sin necesitar Docker.
- Contratos de entorno verifican los nombres y paths fijos que consume cada
  entrypoint y que la proyección runtime no arrastra otras variables ni
  credenciales. Las variables base del container no se copian al plan.
- El build context posterior debe enumerar y hashear estos scripts y su
  dependencia transitiva exacta, sin copiar el repo, `node_modules` del host,
  certificados, claves, `.env` o secretos. No incluirlos por glob.
- Aceptación de este incremento: contratos focales, suite contractual LAB,
  lint Worker y `git diff --check` verdes. No implica build de imagen, inicio de
  container, integración del runner, prueba TLS real o smoke duplex.

## Readiness markers de entrypoint

Los entrypoints fixture/proxy deben emitir al stdout un único marker exacto,
solo después de que `listen` confirme que el listener correspondiente está
activo. El fixture emite `DS_LAB_V2_FIXTURE_READY <runId>\n` y el proxy emite
`DS_LAB_V2_PROXY_READY <runId>\n`; `runId` es el UUID canónico de su plan.
Cada proceso solo emite el marker de su rol y ejecución. El texto usa ASCII y
LF, sin CR, JSON, prefijos, sufijos ni otra salida de éxito. Si la creación o
el bind fallan, no se emite marker; se conserva únicamente el diagnóstico de
fallo estático ya permitido, sin incluir run ID, entorno, requests ni errores
raw.

Los productores y contratos de este incremento escriben y comprueban el marker
exacto después del bind. No implementan el lector de stdout, spawn de Docker,
deadlines, buffering, cancelación, start/attach, readiness probe de red,
conexión secundaria ni cleanup; esas responsabilidades tienen sus propios
contratos antes de integrarse. La aceptación verifica orden listener→marker,
valor exacto por rol/run, una sola escritura de éxito, LF final y ausencia de
marker cuando la creación o escucha rechaza; contratos LAB focales, lint
Worker y `git diff --check` deben pasar.
