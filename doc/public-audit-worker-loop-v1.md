# Bucle aislado del worker de auditoría pública

El bucle v1 reclama como máximo un trabajo cada vez desde la cola pública,
construye un processor para esa claim y mantiene el progreso acotado a las
etapas y códigos permitidos. La etapa interna `persistence` se presenta como
`assembly` en la cola.

Los resultados `ready_for_persistence` e `incomplete` se guardan mediante la
operación atómica `publishUnderLease`. Los resultados `failed` se mapean a un
código público cerrado y solo se marcan tras confirmar la vigencia de la lease.
Una pérdida de lease, un apagado, un error de escritura de progreso o un
conflicto del publisher no inicia una finalización alternativa. Los errores y
diagnósticos no contienen URL, token de lease ni texto de excepciones.

En la frontera del publisher, el loop vuelve a validar el run y el informe con
los contratos completos de Core. Comprueba los enlaces entre ambos DTOs y la
claim (identificador, host, perfil, destino final, redirecciones, estado y
tiempos), reconstruye los campos permitidos y rechaza campos adicionales antes
de persistir.

El módulo recibe puertos de cola pública, publisher, reloj y espera para poder
probar la coordinación sin conectar infraestructura privada. Aún no está
registrado en el entrypoint, no activa tráfico público y no compone por sí solo
la captura ni Luna. Las 14 pruebas del loop y las 13 del processor, además del
typecheck y lint completos de Worker, pasan en el contenedor offline del
proyecto; la suite global de captura y la integración con stores PostgreSQL
siguen siendo gates pendientes antes de conectarlo.
