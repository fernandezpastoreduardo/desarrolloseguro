# Proceso de captura pública v1

## Alcance T08-I.3.1

Implementar el entrypoint que usa el runtime T08-I.1, sin conectarlo a la cola,
al executor compartido, a Luna ni a persistencia. El proceso browser nuevo es
independiente del navegador privado/legacy. Solo observa la navegación inicial
y devuelve el envelope parcial validado de T08-G. La captura de consentimiento,
los controles deterministas, la transferencia visual efímera a Luna y la
persistencia pertenecen a incrementos posteriores.

## Contrato de ejecución

- El ejecutable es
  `apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js`.
  Lee exactamente una línea JSON de stdin, máximo 4 KiB, con el parser T08-G; no
  acepta mensajes posteriores.
- Obtiene el único proxy de la variable fija `DS_PUBLIC_AUDIT_PROXY_URL`, que
  debe ser exactamente `http://public-capture-proxy:3128`. La solicitud no puede
  elegir proxy, host, puerto, bypass, flags de Chromium ni límites. Chromium no
  recibe bypass para loopback: todas las peticiones pasan por CDP y el proxy.
- Lanza Chromium headless con `proxy.server` fijado al endpoint validado, abre
  una página/contexto efímeros y crea una sesión CDP pública. La navegación
  inicial es `https://{hostname}/`; se usan el productor T08-G.1 y el gate de
  requests público. Todas las rutas cierran navegador, contexto y sesión.
- La captura inicial devuelve redirecciones saneadas y estados de navegación.
  No devuelve timeline bruto, rutas, query strings, cookies, valores de storage,
  headers arbitrarios, cuerpos, pantalla ni excepciones en el envelope. El
  consumidor posterior debe convertir evidencia en proyecciones allowlisted.
- Este incremento no interpreta ni modifica el consentimiento. La fase
  `before_consent` queda `unavailable`, consentimiento y controles quedan
  incompletos/skipped con causa concreta y esenciales sin cobertura; el
  resultado nunca puede parecer un run completo ni incluir nota.
- stdout contiene solo una línea serializada por
  `serializePublicAuditCaptureResponseV1`; máximo 1 MiB. stderr solo admite
  códigos allowlisted sin contenido de usuario ni excepción libre.
- El contenedor no recibe API keys, variables heredadas, volúmenes, sockets ni
  identidad de usuario. La configuración de red/TLS/DNS y cleanup permanece
  bajo el runtime que lo invoca.

## Aceptación TDD

1. Tests del runner verifican proxy exacto, Chromium headless, petición inicial,
   gate, redirección final, estado incompleto por etapas futuras y cierre de
   recursos después de éxito y fallo.
2. Tests de proceso verifican request JSON único y acotado, respuesta única
   válida, errores estables y ausencia de URL/query/body/secretos/cookies en
   stdout, stderr y errores.
3. Prueba Chromium real recorre una redirección TLS sintética a través de un
   proxy local de prueba y confirma que el runner solo solicita el proxy fijo;
   no accede a servicios externos. Otro test del productor confirma el rechazo
   previo de un host distinto. La conexión con el proxy egress real del
   contenedor se valida por separado en el gate Docker T08-I.2.
4. El grafo de imports excluye runtime/coordinator privado, auditor privado,
   stores y API. Mantener el ejecutor legacy byte a byte sin cambios.
5. Suite Worker, typecheck, lint, build y Sonar local pasan. No se conecta a
   jobs, no hace push ni despliegue en este subincremento.

## Límites explícitos

El resultado es una observación parcial de la fase inicial; no acredita el
informe ni los estados aceptar/rechazar/retirar. El contenido capturado se
limita a metadatos de red que ya proyecta el timeline; captura de cuerpos,
formularios sintéticos, almacenamiento, WebSockets, `sendBeacon`, screenshot y
el paso efímero de evidencia visual a Luna no se declaran cubiertos aquí.
