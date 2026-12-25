# Textos del dictamen 40, sección B (2026-12-25)

Decidido por el abogado (dictamen 40), sustituye a las decisiones previas (norma 32). Los literales se usan tal cual.
Las secciones B5 (comprobación fuera de versión) y B6 (dos candidatos a rechazar) no se aplican en este cambio.

## Topes (B3)

La frase se elige por el origen publicado del hallazgo del tope (`classification` del hallazgo de `appliedCapFindingRef`
o, sin `scoreV3`, de los grupos causales con ese límite), nunca por el valor del tope.

| Origen | Literal |
|---|---|
| Jurídico, 39 | «La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.» |
| Jurídico, 50 | Literal D3 del dictamen 16 («…por un hallazgo acreditado que se detalla en este informe.»). El literal de deber de información queda sin cablear (ver abajo). |
| Técnico | «La evaluación global está limitada a un máximo de [N] sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.» |
| No identificable en el informe | Literal D3 del dictamen 16 («…por un hallazgo acreditado que se detalla en este informe.»). |

**Decisión de la coordinación (2026-12-25), pendiente del abogado.** El literal «La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con el deber de información, conforme a los criterios de evaluación de DesarrolloSeguro.» no se usa: el único tope
jurídico de 50 que hoy emite el motor es la instalación de cookies no exentas antes del consentimiento (dictamen 10, §3).
Está en `SCORE_V3_COPY.capInformationDuty50`, para cuando exista un hallazgo cuyo origen sea el deber de información.

## Informes ya publicados

Los informes guardan códigos, no textos: los anteriores se siguen leyendo y se presentan con los textos nuevos.

## Sin sitio hoy

- «1 hallazgo técnico» y «Criterios con observación técnica» como rótulos sueltos (B1): no hay recuento ni título de
  hallazgos técnicos en V1.
- «No se ha podido localizar la base jurídica declarada en los elementos examinados.» (B1): ninguna pantalla muestra una
  política no examinada a propósito de la base jurídica.
- B7 (formulario): el formulario no está en esta base (rama `nodo/FORM`).
