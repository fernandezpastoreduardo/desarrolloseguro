# Dictamen jurídico n.º 17. DesarrolloSeguro — Ratificación del régimen sancionador, consolidación documental y requisitos previos a la activación de Luna

Fecha: 22 de diciembre de 2026. Ámbito: España y Unión Europea. Objeto: resolución de las tres reservas identificadas durante la revisión de la documentación y del informe público V2. (Transcripción del texto recibido por el desarrollador.)

## 1. Confirmación de la calificación jurídica y la cuantía sancionadora — Contrastado y confirmado

Tras consultar el texto consolidado de la Ley 34/2002 (LSSI) se confirman las referencias normativas de `doc/public-audit-v2-legal-tracker-findings.md`.

### 1.1. Preceptos aplicables

| Concepto | Fundamento jurídico |
|---|---|
| Obligación de información y consentimiento previo | Art. 22.2 LSSI |
| Tipificación ordinaria | Art. 38.4.g LSSI |
| Calificación jurídica ordinaria | Infracción leve |
| Cuantía máxima | 30.000 € |
| Fundamento de la cuantía | Art. 39.1.c LSSI |
| Organismo competente | AEPD |
| Fundamento de la competencia | Art. 43.1 LSSI |

La tipificación y la cuantía coinciden con el régimen sancionador vigente consultado en el BOE.

### 1.2. Excepción por reincidencia

El art. 38.3.i LSSI contempla calificación grave cuando concurra reincidencia en la infracción del art. 38.4.g, con resolución firme dictada durante los tres años inmediatamente anteriores a la apertura del procedimiento sancionador. En ese supuesto el art. 39.1.b establece una escala de 30.001 a 150.000 euros.

DesarrolloSeguro NO debe inferir la reincidencia a partir de: la repetición de hallazgos en distintos análisis; la cantidad de rastreadores detectados; la persistencia del comportamiento durante varios meses; la existencia de múltiples reglas afectadas. Ninguna de estas circunstancias acredita por sí sola el presupuesto jurídico de reincidencia.

### 1.3. Diferencia entre gravedad metodológica y jurídica

Un hallazgo puede recibir severidad grave conforme a la metodología de DesarrolloSeguro y estar ordinariamente tipificado como infracción leve por la LSSI. Son clasificaciones independientes y compatibles. No procede modificar las ponderaciones ni los topes de 39 o 50 por esta circunstancia.

### 1.4. Aplicación a identificadores transmitidos mediante la red

El art. 22.2 LSSI no se limita a las cookies tradicionales: puede resultar aplicable al acceso a información del terminal mediante otras tecnologías, incluidos determinados mecanismos de seguimiento mediante píxeles, identificadores y URL (Directrices 2/2023 del CEPD). Una mera petición de red a un proveedor de publicidad o analítica no acredita automáticamente dicho supuesto: debe existir evidencia suficiente del almacenamiento o acceso a información del terminal, de su finalidad no exenta y de la ausencia del consentimiento exigible.

### 1.5. Redacción aprobada para la documentación interna

> La utilización de tecnologías de almacenamiento o acceso a información del equipo terminal sin facilitar la información u obtener el consentimiento exigidos por el artículo 22.2 de la LSSI se encuentra ordinariamente tipificada como infracción leve en el artículo 38.4.g de dicha ley, con multa de hasta 30.000 euros conforme al artículo 39.1.c. La potestad sancionadora corresponde a la Agencia Española de Protección de Datos, de acuerdo con el artículo 43.1. La determinación de la responsabilidad, la calificación definitiva y la eventual sanción corresponde exclusivamente a la autoridad competente.

Los artículos 39 bis, 39 ter y 40 contemplan moderación, apercibimiento y graduación; el máximo legal no constituye una previsión de la multa que recibiría el titular del sitio.

**Resolución:** referencia normativa contrastada. Carácter documental interno; NO se autoriza ninguna nueva publicación de cuantías sancionadoras en el producto.

## 2. Reserva documental del dictamen n.º 16 respecto del n.º 13 — Resuelta mediante consolidación

Las redacciones del dictamen n.º 16 son autónomas y no dependen de su coincidencia literal con las del n.º 13. La falta de verificación íntegra del apartado 6 del n.º 13 no las invalida. Para trazabilidad se distingue: **Transcripción** (reproducción literal), **Ratificación** (confirmación de un criterio previo), **Consolidación** (nueva redacción que sustituye o integra las anteriores). Los textos consolidados del dictamen 16 son de esta última categoría.

### 2.1. Texto aprobado para el expediente jurídico

Las redacciones publicables del dictamen n.º 16 son formulaciones autónomas y consolidadas; su aplicación no requiere acreditar identidad literal con dictámenes anteriores. En caso de divergencia textual sobre los mismos supuestos prevalece la redacción del dictamen n.º 16, sin perjuicio de las condiciones sustantivas anteriores no modificadas expresamente.

### 2.2. Efecto sobre el producto publicado

No procede: retirar los textos por no coincidir con el dictamen 13; restaurar versiones anteriores; modificar puntuaciones; recalcular informes por esta causa; desactivar la etapa de consentimiento. Sí procede identificar el dictamen n.º 16 como origen de las redacciones consolidadas y conservar el histórico documental.

**Resolución:** la reserva sobre la procedencia literal no bloquea el MVP.

## 3. Evaluación de interés legítimo y EIPD antes de activar Luna — Requisito previo a la activación · Fuera del MVP

Se acepta aplazar la documentación jurídica específica de Luna mientras esta funcionalidad permanezca efectivamente desactivada y no se realicen tratamientos de datos personales asociados. Debe distinguirse entre desarrollar una funcionalidad y comenzar a tratar datos personales mediante ella.

### 3.1. Evaluación de interés legítimo

Si se fundamenta el tratamiento de capturas mediante Luna en el art. 6.1.f RGPD, debe documentarse previamente una LIA que resuelva: finalidad (interés legítimo concreto y justificado), necesidad (imposibilidad razonable de alcanzar el objetivo con alternativas igualmente eficaces y menos intrusivas) y ponderación (impacto sobre derechos y libertades). Las Directrices 1/2024 del CEPD exigen hacerla antes del inicio del tratamiento. Debe justificarse por qué las comprobaciones deterministas no bastan y qué información necesita realmente el modelo. La disponibilidad pública de los datos o la autorización del titular del dominio no sustituyen la evaluación.

### 3.2. EIPD

La IA no determina automáticamente la obligatoriedad de EIPD; lo hace el art. 35 RGPD cuando sea probable un alto riesgo, y debe completarse antes de iniciar el tratamiento. Antes de activar Luna debe existir como mínimo: evaluación documentada de la necesidad de EIPD; plantilla de EIPD preparada; EIPD cumplimentada si es preceptiva o se mantiene como requisito interno; resolución documentada sobre la aceptación del riesgo residual. Si persiste alto riesgo no mitigable, consulta previa del art. 36 RGPD. Una plantilla vacía no equivale a una evaluación realizada.

### 3.3. Condiciones de activación

| Requisito | Momento exigido |
|---|---|
| Determinación de la base jurídica | Antes del primer tratamiento |
| Evaluación de interés legítimo, si se invoca esa base | Antes del primer tratamiento |
| Evaluación de necesidad de EIPD | Antes del primer tratamiento |
| EIPD, cuando corresponda | Antes del primer tratamiento |
| Evaluación contractual del proveedor | Antes de enviar datos |
| Contrato de encargado, cuando corresponda | Antes de enviar datos |
| Evaluación de transferencias internacionales | Antes de realizarlas |
| Minimización y enmascarado local previo | Antes de enviar datos |
| Política de conservación y eliminación | Antes del primer tratamiento |
| Validación de las salvaguardas técnicas | Antes de la activación |

(Arts. 5, 6, 24, 25, 28, 32, 35, 36 y 44 a 49 RGPD, según corresponda.)

### 3.4. Tratamiento durante el desarrollo y las pruebas

Mientras Luna esté fuera del MVP pueden hacerse pruebas con capturas sintéticas, páginas de prueba sin datos personales, capturas efectivamente anonimizadas, y mocks/respuestas simuladas del proveedor de IA. No pueden aplazarse las obligaciones si se empiezan a tratar datos personales para probar Luna, aunque sea en entorno privado, piloto o noindex. La postergación tampoco exime de las obligaciones ya aplicables al tratamiento de datos personales del motor determinista.

### 3.5. Texto aprobado como requisito interno de despliegue

> La funcionalidad de análisis visual mediante inteligencia artificial permanecerá desactivada hasta que se hayan identificado y documentado las bases jurídicas aplicables, completado las evaluaciones previas correspondientes, verificado las garantías del proveedor y validado las medidas de minimización, enmascarado y seguridad del tratamiento. Este requisito será aplicable desde el primer tratamiento efectivo de datos personales asociado a dicha funcionalidad, incluidos los realizados en entornos de prueba o piloto.

## 4. Resolución final

| Reserva | Resolución | Bloquea el MVP |
|---|---|---|
| Art. 38.4.g LSSI: infracción leve | Confirmada | No |
| Art. 39.1.c LSSI: hasta 30.000 € | Confirmada | No |
| Severidad metodológica grave | Compatible con la tipificación legal | No |
| Procedencia de los textos del dictamen n.º 16 | Consolidación autónoma | No |
| Evaluación de interés legítimo de Luna | Diferida hasta antes del tratamiento | No |
| EIPD y documentación de Luna | Diferidas hasta antes del tratamiento | No |
| Activación de Luna sin las garantías exigidas | No autorizable | Bloquea Luna |

**Conclusión:** ninguna de las tres reservas impide continuar con el MVP determinista. La activación de Luna es una fase independiente, sometida a validación jurídica y técnica previa.

Alcance de la revisión: referencias legales contrastadas con fuentes oficiales. No se ha inspeccionado el Markdown del repositorio ni el estado efectivo del código en producción.
