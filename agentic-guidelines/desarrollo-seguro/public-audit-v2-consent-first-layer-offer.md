# Oferta del primer paso del aviso de consentimiento (hecho observado)

Decisión del desarrollador (2026-12-25): que rechazar en el primer paso cueste dinero NO resta en Legal ni deja la dimensión
sin evaluar por ese motivo; Legal solo resta si se instala sin consentimiento. Nunca se compra nada para verificar. No se
escribe que sea legal ni que esté permitido: no lo decidimos. Esta tarea solo **publica lo visto**; sin hallazgo, candidato,
precepto, resta, tope ni calificación. Heraldo sigue provisional hasta que responda el abogado.

## Contrato compartido con `consentNotice` v1 (`public-audit-v2-consent-notice-visibility.md`)

No se crea otro campo: se amplía `consentNotice` con claves **opcionales y aditivas** (un informe sin ellas es idéntico y los
lectores anteriores a esta ampliación no las usan):

| Clave | Valor |
|---|---|
| `buttons` | lista (1..8) de `{ option, label }`; `option` en `accept`, `reject`, `configure`, `pay`; `label` = texto literal del botón (1..60 caracteres, sin control ni `<` `>`); mismas opciones que `options`; solo con `visible: yes` |
| `declaredPartners` | entero 1..99 999 con el número de socios que declara el propio aviso («Ver nuestros 889 socios»); solo con `yes` |
| `purposeRejectInConfigure` | solo `true`; presente únicamente si se vio que el segundo paso permite rechazar finalidad por finalidad. Ausente = «no se vio» |

Dato para la rama de Transparencia (peso cero): `declaredPartners` y «rechazar en primera capa es de pago»
(`options` contiene `pay` y no `reject`). Se publican como datos; no puntúan.

## Lectura (worker)

`public-audit-v2-first-layer-offer.ts` (función pura sobre los nodos de control ya capturados con contexto de consentimiento):
botones reconocidos con su texto literal (la etiqueta anterior a «: » del nombre accesible), en orden DOM, y socios por patrón
cerrado. `consolidatePublicAuditV2FirstLayerOffers` deja solo lo que leyeron las dos cargas iniciales y descarta socios que no
coinciden. El productor del campo `consentNotice` (bandera `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`, rama `mac/aviso-visible`)
debe llamar a esta lectura con los `controlNodes` de cada carga; `needsConsentContext` ya les da contexto a los botones de pago y
a la declaración de socios.

## Nunca se pulsa un botón de pago

Vocabulario cerrado `public-audit-v2-consent-pay-vocabulary.ts` («Pagar y rechazar», «Pagar para rechazar», «Rechazar y pagar»,
«Rechazar pagando», «Pagar», y sus equivalentes en inglés). Ningún localizador de rechazo devuelve un nodo de pago (filtro
explícito además de la coincidencia exacta del vocabulario de rechazo), y el paso de rechazo solo pulsa lo que el localizador
devuelve. Pruebas: `public-audit-v2-first-layer-offer.spec.ts`.

## Web

Frases llanas OF-1 a OF-4 en el bloque del consentimiento (`consent-notice-presenter.ts`), solo con su dato: OF-3 si `options`
trae `pay` sin `reject`; OF-4 solo con `purposeRejectInConfigure`. Textos provisionales en `textos-a-comprobar-por-el-abogado.md`.

## Criterios de aceptación

1. Informe sin las claves nuevas: idéntico. Claves incoherentes: error del parser.
2. Ningún localizador de rechazo devuelve un botón de pago, ni solo ni junto a un rechazo real.
3. La web no escribe «legal», «permitido» ni sanción; no hay resta ni tope.
4. Prueba real con heraldo.es: se leen «Pagar y rechazar», «Aceptar todas», «Configurar» y 889 socios.

## Pendiente

- Conectar la lectura al productor de `consentNotice` (rama `mac/aviso-visible`).
- Producir `purposeRejectInConfigure`: exige abrir «Configurar» (no es de pago) y leer el segundo paso; no está hecho.
