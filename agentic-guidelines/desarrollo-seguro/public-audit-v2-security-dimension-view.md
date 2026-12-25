# Vista y publicación de la dimensión de seguridad (SEC2: I3 e I4)

Spec de vista que exige la sección 13.1 (S7) de [`public-audit-v2-security-dimension.md`](public-audit-v2-security-dimension.md). Decisión del desarrollador (2026-12-24). No define ni cambia la nota global, sus pesos, la rúbrica ni la versión del informe: que Seguridad entre en la global es otra tarea (SEC4).

## Dato publicado

Campo opcional y aditivo del informe V2, validado en `core/src/public-audit-published-security-dimension-v1.ts`:

| Clave | Valores |
|---|---|
| `policyVersion` | `public-audit-security-dimension-v1` |
| `evaluation` | `scored`, `not_evaluated`, `not_applicable` |
| `score` | entero 0-100, o `null` si no se puede publicar cifra (cobertura menor del 50 %, sin medir o no aplica) |
| `measured`, `applicable` | enteros, `measured ≤ applicable ≤ 6` |

No lleva controles, evidencia ni texto. Los informes sin el campo siguen siendo válidos y no se recalculan.

## Productor

- Bandera `DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED` en el worker. **Apagada por defecto** en código y en `compose.production.yaml`. Un valor no reconocido aborta el arranque.
- Con la bandera encendida: hechos de la run → C1 a C6 → campo. C6 (cookies) queda «no medido», así que la nota es como mucho de 5 de 6 comprobaciones. C3 y C4 solo se miden con `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED`; sin ella, como mucho 3 de 6.
- Un fallo al calcularla no tumba el análisis: el informe sale sin el campo y el worker escribe en `stderr` el evento cerrado `public_audit_v2_security_dimension_failed`, sin datos del sitio.

## Fila «Seguridad» de «Notas por partes»

| Caso | Qué se ve |
|---|---|
| Sin el campo (bandera apagada o informe anterior) | Como hasta ahora: «Previsto». |
| `score` numérico | **Medida**: anillo «Seguridad: N de 100» y «Medida». Si `measured < applicable`, además «Provisional» y «N de M comprobaciones resueltas.». |
| `evaluation = not_evaluated`, o `score = null` | **No evaluada**, sin cifra. Si hay algo medido (cobertura menor del 50 %), además «Nota provisional no disponible.». |
| `evaluation = not_applicable` | **No aplica**, sin cifra. |

- En informes `public-audit-published-report-v2`, la fila con cifra añade «No cuenta en la nota global todavía». Una versión de informe que sume Seguridad a la global no se incluye en esa lista y no muestra el aviso (`security-dimension-model.ts`). Si la nota global cambiara sin cambiar `policyVersion`, hay que actualizar esa condición.
- Cuando la cifra global está oculta por el aviso provisional de HTTP sin cifrar (T1), la fila queda como sin el campo.
- Con el campo presente, el resumen usa el subtítulo y la frase de «notas publicadas» (DS-1 y DS-2).
- Textos: ver `textos-a-comprobar-por-el-abogado.md` (SEC-1 a SEC-3).

## Orden de despliegue

Los parsers son estrictos: un parser anterior rechaza un informe con la clave nueva.

1. Desplegar API, persistencia, worker y web con este parser, con la bandera apagada. Nada cambia en los informes.
2. Comprobar que la versión desplegada de API y web es esta.
3. Encender la bandera en el worker. Una pestaña abierta con la web anterior no podrá leer informes nuevos hasta recargarla.

Para volver atrás, apagar la bandera. No desplegar después una API o web anterior a este parser si ya hay informes guardados con el campo: no se podrían leer. La futura versión de informe que sume Seguridad a la global tiene que admitir también este campo.

## Criterios de aceptación

1. Bandera apagada: informe y pantalla sin cambios.
2. Bandera encendida: el campo sobrevive a la escritura, a la lectura de la API y al parser de la web.
3. Los cuatro casos de la tabla se ven a 390 y 1440 px, en claro y oscuro, sin desbordes.
4. Un fallo del cálculo no cambia el resultado del análisis.

## Cableado en producción de la nota con Seguridad (2026-12-25, auditorías reales)

- Con `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED` el compositor escribe el informe con `rubricVersion: public-audit-rubric-v3` (rúbrica y `score` calculados con la V3) y, con `publishDimensions`, publica `scoreV3.dimensions` (privacidad, legal y rendimiento). Sin esa bandera la rúbrica sigue siendo la V2 y la salida no cambia.
- El lector decide con `rubricVersion` si Seguridad cuenta en la nota global: con V3 no muestra «No cuenta en la nota global todavía» ni el aviso «Rúbrica anterior».
- Con M = 4, `areValidDimensions` admite más dimensiones puntuadas que `resolvedChecks` (una dimensión puntuada con controles sin medir no cuenta como resuelta).
- Seguridad solo se mide con `DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED=true` (hechos de transporte); ahora figura en `compose.production.yaml`, apagada por defecto.
