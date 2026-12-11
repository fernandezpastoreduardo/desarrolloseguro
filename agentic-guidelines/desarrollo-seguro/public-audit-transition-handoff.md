# Punto de continuación: transición de auditoría pública

## Estado al pausar

- Fecha de registro: 2026-12-11.
- Goal: transición completa de auditoría pública V2; permanece **paused** por
  solicitud del desarrollador mientras no haya usage disponible.
- Rama: `main`; HEAD: `a594fc3` (`feat(worker): add V2 capture frame codec`).
- `origin/main` es ancestro de HEAD; HEAD está 145 commits por delante. No se ha
  hecho push, CI ni deploy de esta transición.
- Working tree limpio salvo `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/`, que son contenido sin seguimiento previo
  y se deben conservar sin añadir a commits.
- No se ha modificado la auditoría privada, Grumphya, los contratos V1, sello,
  certificación ni scheduler.

## Decisiones de producto vigentes

- Sustituir desde cero el motor de auditoría pública, sin fallback V1
  permanente. Mantener intactos informes históricos y reglas de certificación.
- El piloto aplica `public-audit-v1` solo a solicitudes públicas iniciadas por
  usuarios. Certificación y escaneos programados siguen en su flujo vigente.
- No enviar formularios ni POST/acciones de escritura a sitios auditados,
  incluso con datos sintéticos. Los envíos sintéticos solo se prueban en el LAB
  local.
- Captura bruta solo efímera en memoria aislada, máximo 16 MiB por análisis; no
  persistir tráfico bruto en este piloto. Se aplaza el volumen cifrado
  dedicado. El permiso de Docker Desktop quedó en 6 GB.
- Si un hallazgo legal está acreditado, gravedad mínima grave; conservar la
  gravedad crítica cuando corresponda. Un grupo causal tiene una sola
  penalización base, la de consecuencia acreditada más grave. La distribución
  se mide por organizaciones receptoras distintas, con identidad y recepción
  acreditadas; IPs/hosts/cookies/requests no bastan. Una captura esencial
  incompleta no produce cifra.
- Diseño de red ya autorizado: navegador aislado conectado solo a red interna,
  proxy fijo como único egress, reglas SSRF actuales. Para Chromium LAB se
  autorizó `libnss3-tools` solo en la imagen efímera LAB.
- No añadir dependencias externas sin autorización explícita; ninguna se ha
  añadido en el bloque documentado aquí.

## Cambios locales completados y commits recientes

- `353303e` especifica schemas exactos de frame executor V2.
- `402525d` añade presupuesto compartido de filas a navegación/network/TLS;
  mantiene límites compatibles con FactsV2 y no cuenta una actualización como
  fila nueva.
- `c85606f` usa deadline monotónico compartido en opener V2 y acota la espera
  del proxy al tiempo restante.
- `0eaa8c5` documenta los límites compartidos y deadlines.
- `9a0147b` resuelve `start` sin payload; URL únicamente en metadata.
- `c90a5dd` reconcilia el spec runtime metadata-only con la expansión de captura
  aprobada, manteniendo aislamiento y seguridad.
- `f56bcc9`, `0168abe` y `8ea02c4` definen e implementan una rúbrica Core V2
  separada. Corrige el caso legal crítico sin cambiar el cálculo V1; usa +2 por
  receptor adicional, máximo 30 por grupo, con un máximo estructural de 2.000
  organizaciones.
- `a594fc3` implementa el codec de frames V2 puro y actualiza documentación.
  Incluye framing incremental, 14 sources allowlisted, autorización antes de
  asignar payload, un frame por llamada, remainder como vista y rechazo de
  truncamiento/UTF-8 inválido/JSON duplicado/metadata inválida.

## Qué está implementado y qué no

Existe assembler RunV2, observador CDP metadata, apertura de topología Docker
V2 con `openBrowser` inyectado, presupuesto de filas y codec de transporte. La
rúbrica Core V2 es pura y tiene pruebas. Ninguno de estos componentes constituye
todavía una auditoría V2 ejecutable de extremo a extremo.

Faltan el state machine host ↔ executor, spawn/duplex Docker funcional, entrypoint
V2, adaptador Playwright/CDP que use el codec y observador, allowlist NSS V2,
runner e imagen LAB V2, y una ejecución Chromium V2 real. El Runner/NSS y las
imágenes LAB actuales son V1; no se activó ni modificó ningún container LAB.
Docker tenía activos SonarQube y su Postgres, sin LAB en ejecución. No hay
captura V2 conectada al Worker, persistencia/API/Informe web V2, ni producto
publicable en producción.

El parser de ReportV2 todavía calcula usando la rúbrica V1. La siguiente tarea
Core de integración debe actualizar ReportV2 para llamar a
`calculatePublicAuditRubricV2`, conforme a
`public-audit-run-report-v2.md`, sin alterar dispatch ni informes V1.

## Comprobaciones conocidas

- Desde los cambios anteriores de Worker: suite completa Worker **2.034 passed,
  2 skipped** y LAB contractual **37/37**. Este resultado es anterior a los
  commits recientes de presupuesto/deadline/codec; hay que volver a ejecutar la
  suite completa tras el siguiente bloque de integración.
- Después del presupuesto de filas/deadline: suites focalizadas **30/30**,
  Worker typecheck y lint focalizado pasaron.
- Rúbrica V2: módulo focalizado **9/9**, Core completo **919/919 en 73
  archivos**, typecheck y lint focalizado pasaron.
- Codec V2: suite focalizada **12/12**, Worker typecheck (incluidos builds de
  Core y Persistencia), ESLint focalizado y `git diff --check` pasaron.
- No ejecutar push hasta reproducir localmente Worker/API/persistencia/privado,
  LAB real, SonarQube local y gates Lighthouse que correspondan. AGENTS.md
  exige SonarQube local desde Docker/dev image, nunca Java del host; Lighthouse
  mínimo 96 en Performance, Accessibility y Best Practices en escritorio y
  móvil. CI/deploy quedan para el gate final.

## Próximas tareas ordenadas

1. Reanudar con `AGENTS.md` y este handoff; conservar las dos carpetas sin
   seguimiento indicadas y comprobar de nuevo rama/HEAD.
2. Revisar y validar el borrador sin commit
   `public-audit-capture-executor-host-v2.md`, creado justo antes de pausar.
   Si se acepta, guardarlo en un commit de spec antes del código. No empezar
   wiring de executor antes de fijar direcciones, reservas/grants, secuencias,
   deadlines, cleanup y límites compartidos.
3. Implementar host state machine y adaptador `spawn`/duplex incremental sobre
   el codec a594fc3; respetar límites globales del protocolo y probar stress
   hasta máximos válidos.
4. Conectar adaptador Playwright/CDP con observer V2 y row budget compartido;
   tratar OOPIF, script diferido y beacon como incompletos si no se pueden
   probar sin ambigüedad.
5. Añadir allowlist NSS V2 separada y LAB V2 aislado. Reutilizar solo paquetes
   ya autorizados/fijados; no cambiar el shim V1. Correr Chromium real con TLS
   válido, CA inválido y SAN incorrecto, redirects, consent, egress/SSRF,
   límites y cleanup.
6. Integrar fuentes expandidas efímeras y consulta interactiva Luna con
   evidencia saneada, `store:false`, sin secretos en el contenedor. No accionar
   formularios reales; no persistir originales.
7. Conectar ensamblado/score V2, persistencia C4, API dedicada y vista web;
   añadir regresiones de historial V1, auditoría privada y rutas/certificación.
8. Ejecutar recorrido integrado local, pruebas Worker/API/Postgres/privado,
   Sonar local, Lighthouse y medición de coste con fixtures reales. Solo tras
   gates verdes continuar con push, CI y deploy autorizados, comprobarlos y
   documentar resultado post-deploy.

No queda una pregunta de producto bloqueante conocida. Si aparece una
ambigüedad nueva, continuar tareas independientes y formular una sola pregunta
con recomendación; no asumir autorización para dependencias, cambios de Grumphya
ni acciones de escritura a sitios externos.
