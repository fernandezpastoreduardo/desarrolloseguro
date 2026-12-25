# Textos del dictamen 40, sección B (2026-12-25)

Decidido por el abogado (dictamen 40), sustituye a las decisiones previas (norma 32). Los literales se usan tal cual.
Las secciones B5 (comprobación fuera de versión) y B6 (dos candidatos a rechazar) no se aplican en este cambio.

## Topes (B3)

La frase se elige por el origen publicado del hallazgo del tope (`classification` del hallazgo de `appliedCapFindingRef`
o, sin `scoreV3`, de los grupos causales con ese límite), nunca por el valor del tope.

| Origen | Literal |
|---|---|
| Jurídico, 39 | «La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.» |
| Jurídico, 50 | «La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo para la instalación de tecnologías sujetas a consentimiento.» (dictamen 41, p.1; sustituye al literal de «deber de información»). |
| Técnico | «La evaluación global está limitada a un máximo de [N] sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.» |
| No identificable en el informe | Literal D3 del dictamen 16 («…por un hallazgo acreditado que se detalla en este informe.»). |

## Dictamen 41, puntos 2 y 3 (2026-12-25)

- **Tarjeta y alcance.** La tarjeta del hallazgo jurídico lleva solo el descargo breve. El resto va en el bloque
  «Alcance jurídico y metodología» (antes «Normativa y procedimiento»): bloque común, alcance en redacción llana propia (aplicación territorial, art. 22.2 LSSI,
  almacenamiento técnico exento, consentimiento previo y competencia de la autoridad) y, con ausencia de
  aviso, su descargo específico.
  El bloque acompaña a todo hallazgo jurídico acreditado, también en el informe que sirve la API sin
  `legalConsequences` (AMT2); el bloque común solo se pinta cuando las hay.
- **Sin incumplimiento.** El resultado de una observación dice «No se ha observado un incumplimiento en las comprobaciones realizadas.».
- **V1.** Una comprobación superada dice «Configuración observada: correcta para esta comprobación.»; no hay chip «Correcto». En la lista de servicios externos queda
  «Observado y explicado».

## Informes ya publicados

Los informes guardan códigos, no textos: los anteriores se siguen leyendo y se presentan con los textos nuevos.

## Sin sitio hoy

- «1 hallazgo técnico» y «Criterios con observación técnica» como rótulos sueltos (B1): no hay recuento ni título de
  hallazgos técnicos en V1.
- «No se ha podido localizar la base jurídica declarada en los elementos examinados.» (B1): ninguna pantalla muestra una
  política no examinada a propósito de la base jurídica.
- B7 (formulario): el formulario no está en esta base (rama `nodo/FORM`).
