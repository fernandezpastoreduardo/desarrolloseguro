# Hallazgo técnico de DNS sin direcciones públicas (V2, corte 3b-3b)

## Alcance

Si el dominio resuelve, pero **todas** las respuestas A/AAAA son direcciones no accesibles desde internet (loopback, privadas, reservadas), el informe V2 publica un hallazgo técnico acreditado `dns_no_public_address`, gravedad `moderate`, sin precepto legal. No toca `/app/` ni la auditoría privada.

## Decisión de alcance

Solo se acredita este caso (decisión del usuario). Un dominio que no resuelve nada, un fallo de resolución, un timeout o un conjunto **mixto** (alguna dirección pública y alguna no) no generan hallazgo: son fallos propios o ambiguos, nunca hechos acreditados.

## Reglas

1. `observePublicDns` resuelve una sola vez. Conjunto 100 % no enrutable y bien formado → `addressClass: "reserved"` con los recuentos; mixto, mal formado o vacío → fallo de resolución como hasta ahora.
2. El baseline V2 admite `reserved`; el adaptador lo publica como hecho DNS `contains_non_public` con autorización `blocked`. El resto de comprobaciones fallan por su cuenta (bloqueo propio) y no generan hallazgos.
3. Core acredita el hallazgo desde la evidencia DNS (`before_consent`, `initial`, `resolved`, `contains_non_public`, `blocked`) citando ambas ramas. Invariante: el worker solo publica esa clase para un conjunto sin ninguna dirección enrutable.
4. Regla causal `dns_no_public_address_v1` validada en core.

## Criterios de aceptación

- Sonda: reservado con recuentos; mixto, mal formado y vacío rechazados.
- Core: evaluación, copy, catálogo, validación causal (válida y manipulada).
- Worker: recorrido completo con hallazgo; sin hallazgo para público o fallo; PostgreSQL y `ds_api`.
