# Dictamen #10 (2026-12-21): ausencia de aviso de consentimiento e instalación de cookies no exentas

Ámbito: España y UE. Nota del propio dictamen: valoración jurídica orientativa, no dictamen profesional firmado por abogado colegiado.

## 1. Preceptos
- Fundamentación principal limitada a la LSSI: art. 22.2 (información y consentimiento previo), art. 38.4.g (infracción leve), art. 39.1.c (sanción de las leves), art. 43.1 (competencia de la AEPD). Directiva 2002/58/CE art. 5.3 como referencia.
- Terminología obligatoria: «cookies no exentas» (no «cookies no técnicas»), porque la exención depende de finalidad y necesidad efectiva.
- RGPD (4.11, 5.1.a, 5.2, 6.1, 7, 12-13, 25, 83) y LOPDGDD 72-76: de aplicación condicionada; requieren acreditar tratamiento de datos personales. No se aplican automáticamente. Posibles reglas independientes futuras con evidencia suficiente.

## 2. Cuantía, organismo, acumulación
- Tipificación administrativa ordinaria: leve (art. 38.4.g). Multa máxima 30.000 € (art. 39.1.c). Organismo: AEPD (art. 43.1).
- Severidad interna de DesarrolloSeguro: grave, diferenciada claramente de la clasificación administrativa.
- No mostrar automáticamente sanciones de hasta 150.000 € (art. 38.3.i, requiere calificación que una auditoría de primera carga no suele poder establecer) ni máximos del RGPD (20 M€ / 4 %).
- Acumulación con la regla A: hallazgos independientes, agrupados bajo la misma familia del art. 22.2 LSSI cuando compartan hechos; no duplicar cuantía potencial; no aplicar dos penalizaciones por la misma instalación; la ausencia de mecanismo es circunstancia adicional de mayor severidad interna. Se citan non bis in idem y art. 29.5 Ley 40/2015.

## 3. Severidad y tope
| Escenario | Severidad interna | Tope |
|---|---|---|
| Instalación previa con mecanismo de consentimiento visible | Grave | 50 |
| Instalación previa sin mecanismo de consentimiento visible acreditado | Grave | 39 |
| Instalación previa con resultado visual indeterminado | Grave, por regla A | 50 |
| Ausencia de aviso sin instalación no exenta acreditada | No es infracción acreditada por sí sola | Sin penalización por esta regla |

Topes no acumulativos, prevalece el más restrictivo: `finalScore = Math.min(calculatedScore, ...applicableScoreCaps)`. El 39 es decisión metodológica de DesarrolloSeguro, no valoración oficial de la AEPD.

## 4. Textos definitivos (literales)

Título del hallazgo:
Instalación de cookies no exentas sin mecanismo visible de consentimiento

Descripción jurídica:
Durante la primera carga de la página analizada, en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se ha acreditado la instalación de cookies no exentas de la obligación de obtener el consentimiento del usuario.

Asimismo, durante el periodo de observación no se ha identificado un mecanismo visible que permita al usuario manifestar su consentimiento antes de dicha instalación.

La instalación de estas cookies sin consentimiento previo resulta incompatible con las obligaciones establecidas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI).

Esta conducta puede constituir una infracción administrativa leve conforme al artículo 38.4.g de la citada ley, sancionable con una multa de hasta 30.000 euros, de acuerdo con su artículo 39.1.c.

La Agencia Española de Protección de Datos es el organismo competente para determinar la existencia de una infracción administrativa y, en su caso, imponer la sanción correspondiente, conforme al artículo 43.1 de la LSSI.

Descargo específico:
El resultado se fundamenta en las evidencias obtenidas durante una auditoría automatizada realizada sobre la página analizada, bajo las condiciones técnicas y temporales de la sesión de navegación.

La identificación de mecanismos visibles de información y consentimiento se encuentra limitada a los elementos accesibles y observables durante dicha sesión, mediante técnicas de inspección automatizada y reconocimiento visual asistido por inteligencia artificial.

El resultado no implica que dichos mecanismos sean inexistentes en otras páginas, dispositivos, ubicaciones geográficas o condiciones de navegación.

La calificación de severidad y su repercusión sobre la puntuación corresponden a la metodología de evaluación de DesarrolloSeguro y no constituyen una calificación administrativa oficial ni una resolución sancionadora.

Se conserva además el descargo jurídico general de la regla A, siempre que sea compatible.

## 5. Reconocimiento visual (Luna)
Principio: la ausencia de detección no equivale a acreditar inexistencia; la IA no puede ser la única fuente de evidencia de la ausencia.

Condiciones mínimas (todas obligatorias): navegador nuevo sin estado de consentimiento; sin interacciones interpretables como aceptación; instalación de cookies acreditada con instrumentación determinista; finalidad no exenta suficientemente fundamentada; registro temporal de la instalación; capturas en distintos momentos de la carga; inspección del DOM renderizado; inspección de iframes y Shadow DOM técnicamente accesibles; reconocimiento visual mediante Luna; comprobación de mecanismos alternativos de consentimiento; ausencia de errores de carga que invaliden la observación visual; conservación de evidencias originales; registro de versión del modelo y criterios de evaluación.

Estados del reconocimiento visual: `present` (mecanismo visible identificado), `absent` (ninguno identificado tras todas las comprobaciones; siempre circunscrito a la sesión analizada), `indeterminate` (evidencias insuficientes, contradictorias o incompletas).

Luna NO puede: determinar autónomamente una infracción legal; establecer la finalidad de una cookie solo por su nombre; considerar inexistente un mecanismo por una única captura; descartar evidencias deterministas contradictorias; convertir un indeterminado en negativo; determinar cuantías; modificar criterios de puntuación. Si visual y determinista se contradicen, prevalece `indeterminate`, sin perjuicio de mantener la regla A. Un mecanismo que aparece tarde no subsana la instalación anticipada, pero tampoco justifica afirmar que no existe.

## 6. Resolución para implementación
Incorporación favorable; categoría: incumplimiento acreditado de la LSSI con circunstancia visual adicional (modalidad cualificada de la regla A, hallazgo público diferenciado); severidad interna grave; tipificación ordinaria leve; precepto art. 22.2 LSSI; sancionador art. 38.4.g; cuantía máxima 30.000 €; organismo AEPD; tope 39/100; sin acumulación económica automática ni de penalización con la regla A; publicación independiente sí; descargo específico sí; reconocimiento visual complementario; visual indeterminado → solo regla A; RGPD no automático.
