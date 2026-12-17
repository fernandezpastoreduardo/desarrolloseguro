# Procesador determinista V2 (entrega V2-3)

> **Estado actual:** implementado y registrado en el worker de producción
> (`public-audit-v2-processor-registry.ts`), con el consumidor activado en producción desde el 2026-12-17. Desde V2-3 se
> añadieron los cortes 3b (hallazgos técnicos de certificado, cabeceras, 5xx y DNS no públicos,
> descritos en sus especificaciones propias). Las frases «E3 no emite hallazgos» y «no se publica»
> de este documento describen el alcance original de la entrega. El procesador con navegador
> (E4-2b) está registrado en producción desde el 2026-12-17 detrás de `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`. La medición de la URL pedida como 404 que menciona la
> sección de medidas no está implementada en el procesador de red.

## Objetivo

Sustituir el procesador sintético de la cola V2 (entrega V2-2) por un procesador
real que mide un dominio con sondas de red legales y publica un informe V2 con
estado `incomplete`. Sin navegador, sin consentimiento y sin Luna: eso son las
entregas V2-4 en adelante. La persona que lo solicita (ciudadana o empresa) ve en
`/app/v2/` qué se midió y con qué evidencia, nunca una puntuación.

## Requisitos acordados con el desarrollador

1. **Medidas** (todas obligatorias): DNS y respuesta HTTPS (`DS-DNS-01`), certificado y
   TLS (`DS-TLS-01`), redirecciones incluida HTTP→HTTPS (`DS-HTTP-01`), cabeceras de
   seguridad (`DS-HDR-01`) y URL pedida / ruta 404 (validación causal existente).
   **Limitación aceptada (A):** el contrato V2 exige que la navegación inicial sea
   `https://dominio/`, así que no se mide si `http://` redirige a HTTPS; las
   redirecciones medibles son las posteriores a la petición HTTPS, y un destino
   distinto del dominio solo se registra, sin seguirse. La redirección HTTP→HTTPS
   queda para una entrega con el contrato ampliado.
   Las **cookies quedan para V2-4**: dependen del estado de consentimiento y solo un
   navegador las observa todas. El contrato V2 de Core no tiene un control de cookies.
2. **Fallos de medida.** Un fallo atribuible al dominio (sin HTTPS, cabecera ausente,
   certificado inválido) es un **hallazgo acreditado** y puntúa en contra según la
   filosofía de infracciones de `legal-evidence-and-sanctions.md`. Un fallo propio
   (timeout, red del worker, presupuesto agotado) deja la medida en «no medida» con
   causa cerrada y no cuenta en contra del dominio.
3. **Presentación.** Un informe `incomplete` muestra estado y lista de medidas con
   resultado y evidencia. **Sin puntuación global ni parcial**: el score del informe es
   `not_evaluable` con `essential_observation_incomplete`.
4. **Privacidad.** Solo se persisten hechos mínimos y acotados: versión de TLS, fechas y
   validez del certificado, presencia y valor de seguridad de cabeceras, cadena de
   redirecciones y códigos de estado. Nunca cuerpos de respuesta, cabeceras completas ni
   valores de cookies. La 404 se prueba con el código de estado.
5. **Egress.** 10 s por sonda y 60 s por análisis; máximo 5 redirecciones, solo al mismo
   dominio o a sus subdominios (un salto a otro dominio se registra como hallazgo y no se
   sigue); rechazo de IP privadas, loopback o reservadas con DNS fijado; sin
   reintentos; el `User-Agent` identifica a DesarrolloSeguro. **Decisión (opción A):** el
   procesador reutiliza el perfil `transport-v1` mediante el coordinador aislado, por lo
   que rigen los límites del broker V1 (24 peticiones y 2 MiB por análisis) en lugar de
   8 peticiones y 64 KiB.

## Alcance de la entrega

- **E3 no emite hallazgos**: el informe `incomplete` lista las medidas y su evidencia, sin
  puntuación. Los hallazgos acreditados llegan en la entrega 3b.
- Si todas las sondas fallan sin ningún dato, el análisis termina `failed`
  (`capture_failed`) y no publica informe.

## Límites

- Solo V2: no se modifica `/app/`, el worker V1, `ScanJobProcessor`, la auditoría
  privada (`internal-audit-*`, `processor-auditor-*`) ni scheduler, sello o certificación.
- Sin dependencias nuevas. Reutiliza el transporte aislado y la política de egress que ya
  existen (`transport-v1-*`, `pinned-*`, `egress-destination-policy`,
  `public-audit-deterministic-baseline-v1`); si una pieza reutilizada no cumple los
  límites anteriores, se endurece en esa pieza, no se duplica.
- Bandera: el procesador se registra en `public-audit-v2-processor-registry.ts`. El
  consumidor y la admisión están activados en producción desde el 2026-12-17 por decisión del desarrollador (`DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true` por defecto en `compose.production.yaml`; sin variable, el código arranca con `false`). Para apagarlos, fijar `false` y redesplegar.
- Cambios en `/app/v2/` limitados a mostrar la lista de medidas del informe `incomplete`.
  Sin puntuación, sin ranking, sin comparación entre dominios.
- Fuera de alcance: navegador, cookies, consentimiento, Luna, rendimiento, accesibilidad,
  transparencia, puntuación ética.

## Diseño

Módulos pequeños con contrato y pruebas propias (SOLID, norma 22):

- **Sondas**: reutilizan el observador de transporte V1 y producen hechos DNS, TLS,
  redirecciones y cabeceras con presupuesto compartido (límites del broker V1, 60 s).
- **Clasificación de causas**: separa «atribuible al dominio» (hallazgo) de «propia»
  (no medida), con tabla cerrada de causas. Ninguna excepción genérica se convierte en
  hallazgo.
- **Ensamblado**: construye `captureFacts`, `RunV2` (estado `incomplete`, ramas de
  consentimiento «no alcanzadas» con causa de captura), las mediciones deterministas, los
  hallazgos y el informe V2 con score `not_evaluable`, y valida todo con los parsers de
  Core antes de entregarlo.
- **Contexto 404**: la sonda de la URL pedida alimenta la validación causal existente.
- **Procesador**: orquesta sondas → clasificación → ensamblado respetando la señal de
  cancelación y el progreso por etapas de V2-2 (`target_resolution`, `navigation`,
  `deterministic_checks`, `assembly`); falla con códigos cerrados.

## Criterios de aceptación

1. Pruebas unitarias por módulo: sondas contra servidores locales (éxito, sin HTTPS,
   certificado inválido, redirección a otro dominio, bucle de redirecciones, respuesta
   mayor de 64 KiB, timeout, DNS a IP privada), clasificación de causas, ensamblado.
2. El agregado generado pasa los parsers de Core y la validación causal; el informe es
   `incomplete`, con score `not_evaluable` y lista de medidas con evidencia.
3. Un fallo atribuible al dominio produce hallazgo con evidencia y un fallo propio produce
   «no medida» sin hallazgo; ambos casos cubiertos con pruebas.
4. Los límites de egress se verifican con pruebas: nunca más de las peticiones del broker V1, nunca más de
   5 redirecciones, nunca fuera del dominio, nunca a IP no públicas, nunca reintentos.
5. No se persiste ningún cuerpo, cabecera completa ni valor de cookie (prueba que
   inspecciona el agregado publicado).
6. PostgreSQL real con roles reales: `ds_api` encola → consumidor con el procesador real
   contra un servidor HTTPS local de prueba → informe publicado → `ds_api` lo lee; incluye
   un dominio sin HTTPS y un fallo propio.
7. `/app/v2/` muestra la lista de medidas del informe `incomplete` sin puntuación;
   Lighthouse ≥ 96 en escritorio y móvil, Playwright con el recorrido solicitar →
   ver informe.
8. `/app/` y la auditoría privada no cambian de resultado; typecheck, lint, Vitest,
   `pnpm test:postgres`, Playwright, Lighthouse y Sonar local pasan.
9. Documentación para personas en `doc/` con medidas, límites y significado de «no
   medida» frente a hallazgo.

## Riesgos conocidos

- El contrato V2 está construido en torno a dos ramas de consentimiento; un informe sin
  navegador necesita representar esas ramas como «no alcanzadas». Si el parser no lo
  admite sin ampliar el contrato, se detiene la implementación y se consulta al
  desarrollador antes de modificar Core.
- Las piezas reutilizables proceden del laboratorio V1 y de ramas de trabajo acumulado.
  Solo se traen piezas acotadas, con pruebas, sin fusionar ramas.
