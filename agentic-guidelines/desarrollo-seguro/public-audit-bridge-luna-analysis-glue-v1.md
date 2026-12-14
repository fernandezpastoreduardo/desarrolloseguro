# Adaptador de decisiones Luna para el análisis del puente v1

## Alcance

Este incremento conecta el decisor de consentimiento, que valida imagen y
selección con políticas deterministas, con el orquestador de las dos ramas del
puente. No conecta el worker de producción, no configura credenciales, no
realiza solicitudes reales a OpenAI, no cambia el protocolo del puente ni
agrega evidencia, persistencia o informes.

## Comportamiento

- La factory recibe el `interpret` ya limitado del cliente de Luna y devuelve
  un runner que acepta las opciones de transporte y análisis existentes.
- El runner delega la secuencia completa a
  `runPublicAuditCaptureBridgeAnalysisV1`; comparte su deadline y presupuesto
  binario entre `reject` y `accept_withdraw`.
- El adaptador de consentimiento interpreta solo el baseline inicial de cada
  rama y el estado aceptado posterior a la recarga donde debe localizarse la
  retirada. Los comandos de recarga y los cierres de los estados intermedios
  los produce el orquestador determinista.
- La salida es exclusivamente un comando de puente validado o `close`. Una
  respuesta ambigua, no autorizada, cancelada o fallida cierra la sesión de esa
  rama; nunca emite una acción alternativa ni expone la evidencia.
- No se añade ni instala ninguna dependencia.

## Criterios de aceptación

1. Un test integrado con `runSession` simulado completa ambas ramas y verifica
   rechazo, aceptación, recarga, retirada y recarga final con tres llamadas a
   `interpret`; las recargas y el cierre final no invocan Luna.
2. Los tests prueban decisión no autorizada y excepción de `interpret`, ambas
   terminan en `close` y el resultado no informa una rama completa.
3. Las dos sesiones reciben el mismo objeto de presupuesto y el segundo
   timeout refleja el tiempo remanente del deadline común.
4. No se realizan solicitudes de red ni llamadas reales a OpenAI.
5. Pasan las pruebas dirigidas, ESLint, typecheck del worker y diff-check.

## Límite

Esta composición valida la decisión en memoria, pero no la inyección de
`OPENAI_API_KEY`, la coordinación Docker ni el enlace del bridge en el
`worker-composition`; esos son incrementos de integración posteriores.
