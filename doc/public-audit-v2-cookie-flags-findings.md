# Cookies propias sin el atributo Secure (motor V2)

## Qué detecta

Cuando el navegador observa, antes de que el usuario elija nada en el aviso de cookies, cookies que instala el propio sitio auditado (primera parte) y que no llevan el atributo `Secure`, el informe muestra un **hallazgo técnico acreditado**: «Falta el atributo Secure en cookies propias».

El atributo `Secure` indica al navegador que la cookie solo puede enviarse por conexiones cifradas. Sin él, la cookie puede viajar también por conexiones sin cifrar.

El hallazgo se titula «Cookies del dominio analizado sin atributo Secure» y dice: «Se han identificado cookies del dominio analizado que no incorporan el atributo Secure. En determinadas condiciones, el navegador podría enviarlas mediante conexiones HTTP sin cifrar.»

El hallazgo:

- es **leve** (gravedad baja) y no tiene precepto legal, ni multa, ni tope de nota;
- aparece fuera de las dimensiones de puntuación, como los hallazgos de cabeceras;
- no es un incumplimiento legal: el informe no lo presenta como tal.

## Qué no detecta

- Cookies de terceros (otros dominios distintos del sitio auditado).
- Cookies que aparecen solo después de rechazar o retirar el consentimiento.
- Cookies con `Secure` activo.
- Una medición no disponible: si el navegador no pudo observar las cookies, no hay hallazgo.
- Los atributos `HttpOnly` y `SameSite`. Quedan aplazados (ver `wanna-bes.md`).

## Cómo se presenta la lista de cookies

El hallazgo cuenta y lista las cookies afectadas **por nombre, una vez cada una**. Una misma cookie se mide en varias ramas de la auditoría (rechazar y retirar el consentimiento); el informe no la repite por cada rama. Los valores de las cookies nunca se publican.

Internamente el hallazgo conserva una referencia por cada fila medida, así que la evidencia no se pierde. La presentación visual de esa lista aún no está implementada.

## Cómo se verifica

El hallazgo solo aparece si la medición lo demuestra y el validador lo recalcula desde las cookies medidas. Un hallazgo alterado en el informe no se acepta. La especificación técnica está en [`agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-flags-findings.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-flags-findings.md).
