# Hallazgo técnico de error 5xx en la portada (V2, corte 3b-3a)

## Alcance

Si la portada responde directamente con un estado 5xx y esa respuesta queda **confirmada por una segunda petición independiente**, el informe V2 publica un hallazgo técnico acreditado `http_server_error`, gravedad `moderate`, sin precepto legal. No toca `/app/` ni la auditoría privada. DNS sin direcciones públicas queda para el corte 3b-3b.

## Decisión de confirmación

La sonda ya hace dos peticiones a `/` (HEAD y GET, lanzadas a la vez). El hallazgo exige que **ambas** devuelvan 5xx. Es una confirmación frente a fallos de un método, no frente a fallos muy breves del servidor (ambas son simultáneas); una segunda ronda espaciada queda como mejora aplazada.

## Reglas

1. El adaptador del worker solo publica un estado 5xx del GET cuando el HEAD también devolvió 5xx. Si el HEAD no confirma, la observación HTTP pasa a no disponible (`http_metadata_unavailable`) y no hay hallazgo; un 5xx sin confirmar nunca se presenta como hecho.
2. Core acredita el hallazgo desde la evidencia `http` del documento (`before_consent`, `initial`, transición `initial`, estado 500–599) y cita la de ambas ramas. Con redirección no hay hallazgo (el estado final no se observa en E3).
3. Regla causal `http_server_error_v1`; la validación causal recalcula el hallazgo desde los hechos medidos.
4. Los fallos propios del auditor (timeout, presupuesto) nunca generan hallazgo.

## Criterios de aceptación

- Core: evaluación, copy, catálogo y validación causal (válida y manipulada).
- Worker: GET 5xx + HEAD 5xx publica el hallazgo; GET 5xx con HEAD 200 no; GET 200 con HEAD 5xx no; recorrido PostgreSQL y `ds_api`.
