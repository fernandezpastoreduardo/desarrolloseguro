# Punto de continuación: transición de auditoría pública

## Estado al reanudar

- Fecha de registro: 2026-12-12.
- Goal: transición completa de auditoría pública V2; reanudado para continuar
  con el primer LAB V2 Chromium aislado.
- Rama: `main`; los incrementos de transporte y bridge están comprometidos
  localmente. `origin/main` es ancestro de HEAD. No se ha hecho push, CI ni
  deploy de esta transición.
- Working tree limpio salvo `.pnpm-store/` y
  `apps/desarrolloseguro.worktrees/`, que continúan sin seguimiento y se
  conservan intactos, fuera de commits.
- No se ha modificado la auditoría privada, Grumphya, los contratos V1, sello,
  certificación ni scheduler.
- No había contenedores Docker en ejecución en la comprobación de reanudación.
  No se arrancó ninguno para este bloque.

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
- `128a017` conecta el parser/assembler publicado ReportV2 con la rúbrica V2,
  incluyendo penalización por distribución acreditada y topes de gravedad.
- `15a0242` especifica el transporte duplex de streams Docker para V2.
- `bbbbed6` añade la state machine del host executor, admisión de cabecera
  antes de materializar payload, contadores compartidos de filas y codec de
  consentimiento/decisiones estructuradas.
- `26b8cae` añade el proceso Docker duplex binario V2.
- `0959277` añade el bridge host V2, las pruebas de contrato y actualiza este
  handoff/documentación.

## Qué está implementado y qué no

Existe assembler RunV2, observador CDP metadata, apertura de topología Docker
V2 con `openBrowser` inyectado, codec de transporte, state machine host y
rúbrica ReportV2. Son módulos aislados y no constituyen todavía una auditoría
V2 ejecutable de extremo a extremo.

Existe el proceso Docker duplex y el bridge host como módulos aislados. Faltan
un adaptador Playwright/CDP que use el codec y observer V2, entrypoint público
V2, allowlist NSS V2, runner e imagen LAB V2, y una ejecución Chromium V2 real.
El Runner/NSS y las imágenes LAB actuales son V1. No hay captura V2 conectada
al Worker, persistencia/API/informe Web V2 completos, ni producto publicable en
producción.

## Comprobaciones conocidas

- Worker: suite completa **2.096 passed, 2 skipped** y LAB contractual
  **37/37** tras integrar el bridge.
- Las pruebas y contratos de auditoría privada/V1 permanecen sin cambios; no se
  modificó código privado ni se detectó una regresión en esos contratos durante
  este bloque.
- Después del presupuesto de filas/deadline: suites focalizadas **30/30**,
  Worker typecheck y lint focalizado pasaron.
- Rúbrica V2: módulo focalizado **9/9**; Core completo **921/921**, typecheck y
  lint pasaron.
- Host state machine + codec V2: suite focalizada **34/34**, Worker typecheck y
  lint completos pasaron.
- Proceso Docker duplex V2: suite Worker completa **2.089/2.089 ejecutadas**, 2
  skipped; LAB contractual **37/37**; typecheck, lint y `git diff --check`
  pasaron. La primera ejecución sandboxed falló en 163 pruebas por `EPERM` al
  abrir sockets Unix; la repetición autorizada con acceso local pasó.
- Bridge host V2: codec/host/duplex/bridge focalizados **38/38**, Worker
  completo **2.096 passed, 2 skipped**, LAB contractual **37/37**, typecheck,
  lint y `git diff --check` pasaron. Una revisión independiente no detectó
  bloqueos. El opener externo sigue siendo dueño del cleanup Docker; la
  integración debe confirmar cleanup también tras error/abort, no solo cierre
  exitoso.
- No ejecutar push hasta reproducir localmente Worker/API/persistencia/privado,
  LAB real, SonarQube local y gates Lighthouse que correspondan. AGENTS.md
  exige SonarQube local desde Docker/dev image, nunca Java del host; Lighthouse
  mínimo 96 en Performance, Accessibility y Best Practices en escritorio y
  móvil. CI/deploy quedan para el gate final.

## Próximas tareas ordenadas

1. Implementar la especificación revisada
   `public-audit-capture-chromium-smoke-lab-v2.md`: LAB independiente con fixture HTTPS
   sintético, proxy limitado al fixture y Chromium efímero en red interna. Probar
   redirect, TLS válido, CA inválido y SAN incorrecto mientras el CA es
   confiado, sin desactivar validación, egress directo denegado y cleanup con
   centinela. La topología mínima requiere tres contenedores efímeros. Reutilizar
   Playwright y dependencias ya fijadas; usar
   `libnss3-tools` solo en imagen LAB según la autorización previa. Mantener el
   LAB V1 intacto.
2. Conectar luego el opener V2 y el bridge con cleanup comprobado en éxito,
   error y abort; hacer que el executor Chromium V2 use Playwright/CDP,
   observer V2 y row budget compartido. Tratar OOPIF, script diferido y beacon
   como incompletos si no se prueban sin ambigüedad.
3. Completar cobertura de TLS/SAN, redirects, consentimiento, egress/SSRF,
   límites y cleanup en LAB V2; no conectar producción hasta que el recorrido
   real pase.
4. Integrar fuentes expandidas efímeras y consulta interactiva Luna con
   evidencia saneada, `store:false`, sin secretos en el contenedor. No accionar
   formularios reales; no persistir originales.
5. Conectar ensamblado/score V2, persistencia C4, API dedicada y vista web;
   añadir regresiones de historial V1, auditoría privada y rutas/certificación.
6. Ejecutar recorrido integrado local, pruebas Worker/API/Postgres/privado,
   Sonar local, Lighthouse y medición de coste con fixtures reales. Solo tras
   gates verdes continuar con push, CI y deploy autorizados, comprobarlos y
   documentar resultado post-deploy.

No queda una pregunta de producto bloqueante conocida. Si aparece una
ambigüedad nueva, continuar tareas independientes y formular una sola pregunta
con recomendación; no asumir autorización para dependencias, cambios de Grumphya
ni acciones de escritura a sitios externos.
