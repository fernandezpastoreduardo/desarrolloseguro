# Runtime de navegador para rechazo de consentimiento v1

## Alcance del incremento T08-I.3.5

Implementar el extremo browser del protocolo de sesión pública acordado en
`public-audit-consent-rejection-session-v1.md`: recibe `start`, mantiene un
único proceso y contexto Chromium, emite el snapshot `before_consent`, acepta
un único `reject` ligado a ese snapshot, revalida el control, ejecuta como
máximo un click accesible y emite el snapshot de fase `rejected`. El Worker
permanece fuera del contenedor y Luna se conecta después desde el host. Este
incremento no integra todavía el runtime Docker del Worker, la cola pública,
persistencia, API ni UI; no modifica el ejecutor one-shot ni rutas privadas.

## Contrato de proceso

- Entrada y salida son líneas JSON UTF-8 acotadas por el transporte duplex
  existente. Cada línea se valida antes de usarla; no se aceptan texto extra,
  URLs, selectores, scripts, fases arbitrarias ni comandos repetidos.
- Primera entrada: `start` válido. Primera salida: snapshot inicial de
  `before_consent` con navegación, cronología y captura visual saneada.
- Segunda entrada opcional: `reject` validado contra el request, turno,
  `snapshotId` y fase actuales. La acción llama a la política determinista y al
  ejecutor accesible existentes. Resultado terminal incluye estado categórico
  y snapshot `rejected` solo si el click se aplicó; fallo o incertidumbre no se
  presenta como rechazo observado.
- La alternativa `close` termina la sesión sin click. Ninguna entrada después
  de `close`, ni más de un rechazo, puede activar controles.
- El CDP permanece activo entre snapshots y cambia a `rejected` únicamente
  después de un click aplicado. Un click incierto deja la sesión incompleta y
  sin afirmación de fase.
- En `finally` se cierran observador, CDP, contexto y Chromium. Un error de
  cleanup impide una salida terminal publicable. La salida nunca incluye URL,
  cuerpo, cookie value, storage value, credencial, texto arbitrario de error ni
  bytes originales de red.
- No se añaden dependencias. El proxy es el endpoint fijo ya aprobado; el
  navegador no obtiene egress directo.

## Aceptación TDD

1. Tests de contrato cubren `start → snapshot → close` y
   `start → snapshot → reject → rejected snapshot → close`, además de entrada
   malformada, correlación errónea, fase/turno stale, doble rechazo, abort y
   cierre forzado.
2. Tests del runner inyectan una página y observador falsos para verificar
   orden, una sola acción, cambio de fase solo después del click aplicado y
   cleanup en éxito y todos los fallos.
3. Fixture HTTPS Chromium conserva la misma página, muestra el botón de
   rechazo, emite ambos snapshots y demuestra en la cronología la frontera de
   fase. Casos oculto, obsoleto, duplicado, deshabilitado y fallo de click no
   producen un `rejected` observado.
4. La revisión de imports confirma que el runner público no importa
   `privacy-browser`, coordinador privado, persistencia privada ni rutas
   privadas. El protocolo one-shot existente conserva su contrato.
5. Suite worker, laboratorio de contratos, typecheck, lint, build, cobertura y
   Sonar local pasan en el bloque antes de cerrar esta tarea.

## Límites

El proceso del navegador aún no está invocado por el Worker/Docker de
producción. Este runtime no demuestra que la web respete el rechazo, validez
legal del consentimiento, ni una puntuación. La integración host-side y el
recorrido de producción son tareas posteriores.
