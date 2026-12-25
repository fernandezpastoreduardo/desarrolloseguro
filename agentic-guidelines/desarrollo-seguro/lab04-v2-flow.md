# LAB-04: recorrido V2 de principio a fin

Estado: especificación y diseño (mac/lab04-v2). Sin implementar. Se implementa sobre `nodo/TRF`; hasta que el coordinador
confirme el deploy 11 no se ejecuta Docker pesado.

## Problema

LAB-04 (`scripts/run-development-security-public-audit-lab-04.sh`) entra por `/app/` y la ruta V1, así que no ejecuta el
motor V2, y acepta cualquier informe. Además fija `DEVELOPMENT_SECURITY_PROCESSOR_TRANSPARENCY_ENABLED=false`. Por eso no vio
que el coordinador descartaba todas las observaciones por no pasar la bandera `transparency` (fallo detectado solo en producción).

## Alcance

Mantener el recorrido V1 sin cambios y añadir DESPUÉS un recorrido V2 completo contra un sitio de laboratorio propio, nunca
webs reales: API de admisión V2, worker, coordinador de ejecución, ejecutor del navegador, persistencia y lectura del informe
por la API. Usa las banderas por defecto de `compose.production.yaml` (el laboratorio no puede apagar ni encender ninguna
bandera V2; solo las que ya sobrescribe el recorrido V1, que se justifican una a una en el script).

## Comportamiento exigido

1. Solicita un análisis V2 del sitio de laboratorio por la API (mismo contrato que usa la web: admisión, estado del trabajo,
   lectura del informe) y espera a un estado terminal acotado.
2. El informe leído por la API debe estar `complete` (estado del informe y `coverage.essentialObservationStatus`). Si no, el
   laboratorio FALLA mostrando la etapa y los códigos del worker (diagnóstico seguro: etapa, `causeCode`, códigos de
   `public_audit_stage_error` y de los diagnósticos del coordinador; nunca URL, cabeceras, cookies ni contenido).
3. El informe debe traer mediciones presentes (no `not_evaluated` por ausencia de dato) de: consentimiento (`consentStage`),
   Transparencia, rendimiento (`performanceMeasurements`), accesibilidad (`accessibilityMeasurements`) y seguridad
   (cabeceras, TLS y cookies de sesión). Cada ausencia se nombra en el fallo.
4. La lectura del informe por la API (`GET` del informe V2 con el `reportId` devuelto) responde sin error y el cuerpo valida
   con `parsePublicAuditPublicReportV2`.
5. Salida de diagnóstico por etapa: admisión, cola, worker (captura, rendimiento, accesibilidad, seguridad, ensamblado,
   publicación), persistencia, lectura. Un fallo en una etapa no oculta el estado de las demás (norma 23).

## Dos variantes del sitio de laboratorio

- **A. Con aviso de cookies:** página con mecanismo de consentimiento y botón «Rechazar»; antes de elegir no instala cookies
  no exentas. Espera: informe `complete`, etapa de consentimiento `applicable`, sin hallazgo de seguimiento previo.
- **B. Sin aviso y con cookie no exenta:** instala una cookie de analítica sintética sin ningún mecanismo. Espera: informe
  `complete`, etapa de consentimiento `absent` con tope aplicable, hallazgo acreditado de instalación sin aviso.

Ambas con certificado propio del laboratorio (el mismo par que ya usa el recorrido V1), cabeceras de seguridad parciales
conocidas y una cookie de sesión sin `Secure`, para que Seguridad tenga entradas medibles.

## Demostración de que detecta

El laboratorio es una prueba: debe fallar con el defecto y pasar con el arreglo.

- Contra `16f42033` (coordinador descarta observaciones por la bandera `transparency`): FALLA en la comprobación 3 con
  «Transparencia ausente» y las etapas/códigos del worker.
- Contra `nodo/TRF` (o `mac/lote11` cuando lo contenga): PASA.
- Evidencia: las dos salidas se guardan en `~/.claude/ds-tools/out/mac-lab04-v2/` y se resumen en la documentación.

## Diseño

- Reutiliza la pila efímera de LAB-04 (proyecto Compose único, etiqueta de ejecución, red interna sin puertos al host) y el
  fixture HTTPS (`worker/scripts/public-audit-lab/https-fixture.mjs`), ampliado para servir las dos variantes.
- El recorrido V2 va en un módulo propio (`worker/scripts/public-audit-lab/v2-flow.mjs`) con un contrato ejecutable
  (`v2-flow.contract.mjs`): construye la petición, sondea el trabajo, lee el informe y evalúa las comprobaciones 2 a 4 como una
  función pura sobre el JSON del informe y los diagnósticos (comprobable sin Docker). El script de shell solo orquesta.
- Un reloj acotado por etapa (admisión, cola, ejecución, lectura) con límite total explícito; sin reintentos que oculten fallos.
- Nombre del sitio de laboratorio: debe superar la puerta de admisión V2 (nombre con punto, no reservado, puertos 80/443, sin
  IP literal). Se resuelve por la red interna con el alias del fixture y se confía en su certificado igual que en V1.
  Decisión por comprobar al implementar: si la política de nombres rechaza el alias, se usa un nombre sintético admisible
  mapeado en el DNS interno del laboratorio, nunca un dominio real.
- Limpieza: todos los recursos con la etiqueta de ejecución (`com.desarrolloseguro.ephemeral=<id>`); `docker rm --force
  --volumes`; sin `prune`. Se ejecuta aunque falle.

## Criterios de aceptación

1. `bash scripts/run-development-security-public-audit-lab-04.sh` ejecuta V1 y después V2 con las dos variantes y termina 0 con
   la corrección.
2. Con `16f42033` termina distinto de 0 con la etapa y los códigos del worker en la salida.
3. El contrato `v2-flow.contract.mjs` cubre: informe incompleto, falta de cada medición, lectura inválida y variantes A y B.
4. Sin recursos Docker huérfanos al terminar, también si falla.
5. La documentación para personas (`doc/`) describe el laboratorio una vez implementado y verificado.
