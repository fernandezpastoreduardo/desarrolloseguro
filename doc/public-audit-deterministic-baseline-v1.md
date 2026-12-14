# Baseline determinista de red v1

El baseline es un módulo interno de preparación para la nueva auditoría
pública. Mide hechos de transporte sin llamar a Luna ni calcular hallazgos,
gravedad, nota o certificación. Todavía no forma parte del recorrido de una
auditoría publicada ni está conectado a la persistencia o al informe.

Además de la comprobación de raíz `execute(hostname, signal)`,
`executeTarget({ hostname, targetUrl }, signal)` comprueba la ruta exacta de la
URL solicitada. Acepta solo HTTP(S), el mismo hostname y una URL canónica sin
credenciales, query ni fragmento. DNS se ejecuta por hostname; TLS, HTTP y
cabeceras usan el `pathname`. No rastrea enlaces y no incluye la ruta en el
resultado del baseline.

## Qué observa

Ejecuta cuatro comprobaciones con el transporte determinista existente, para
la raíz o para la ruta solicitada según la entrada:

- DNS público: clase de dirección y cantidades A/AAAA; no devuelve IP.
- TLS: validez de certificado, coincidencia de hostname y versión negociada.
- HTTP: código de respuesta (incluido un 404), esquema final y redirección
  explícita cuando el observer aporta hostnames de origen y destino coherentes.
- Cabeceras: presencia de HSTS, `nosniff`, protección de frames, política de
  referrer y CSP, proyectadas a booleanos.

Cada control devuelve `observed`, `unknown` o `failed`, junto con cobertura y
una causa categórica. `unknown` indica que falta evidencia o que el transporte
no pudo observarla; no equivale a un resultado negativo. El módulo elimina IP,
URLs, rutas, cabeceras crudas, payloads, cookies, secretos y claves no
reconocidas. Tampoco atribuye un hostname a una empresa o jurisdicción.

## Cuotas y límites de uso

El módulo contabiliza hasta 24 solicitudes y 2 MiB de resultados por análisis,
con un máximo de dos sondeos concurrentes. Si el agregado excede una cuota,
detiene los sondeos posteriores, oculta la evidencia afectada y deja la
cobertura incompleta. Si una operación lanza una excepción sin contadores, se
detienen los sondeos restantes y el total se comunica como desconocido.

Esta contabilidad no limita en tiempo real el tráfico de red: el observer
actual devuelve sus contadores después de cada operación y no recibe un
presupuesto remanente que pueda aplicar durante la lectura de la respuesta.
Por ese motivo el baseline no sirve como control de egress y no debe habilitarse
en producción hasta que el transporte pueda aplicar una cuota compartida
durante la lectura.

## Estado y verificación

Las pruebas usan observers stub y no llaman a destinos externos. La suite
dirigida se ejecuta con:

```sh
pnpm --dir apps/desarrollo-seguro/worker exec vitest run src/public-audit-deterministic-baseline-v1.spec.ts
```

El baseline no cambia contratos de auditoría privada, perfiles existentes,
reglas históricas de nota, almacenamiento ni comportamiento del informe.
