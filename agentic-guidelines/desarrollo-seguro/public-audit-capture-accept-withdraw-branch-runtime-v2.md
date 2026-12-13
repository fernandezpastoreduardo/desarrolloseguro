# Runtime de aceptación y retirada de la captura pública V2

## Alcance

Implementar la rama `accept_withdraw` del executor aislado V2 y conectarla a
los siete checkpoints ya definidos por la sesión. La rama conserva una sola
Page, BrowserContext, sesión CDP, proxy, deadline, señal de cancelación y
ledger de cuota durante su vida. El runtime de rechazo existente debe
mantener su contrato.

Este incremento no conecta Worker/API con el procesamiento de producción, no
persiste tráfico bruto, no altera auditoría privada, sello, certificación o
scheduler, y no añade dependencias.

## Secuencia y dependencias

1. En índice 2, navegar una vez al `targetUrl`, observar antes de la navegación
   y producir `accept_withdraw/before_consent/initial`. Tras publicar los
   hechos saneados, pedir una interpretación de intención `accept_all` para el
   prompt correlacionado.
2. Solo con banner, imagen, certeza, intención y control confirmados, revalidar
   el mismo control accesible, único, visible, habilitado y semánticamente
   compatible; ejecutar como máximo un clic. La evidencia posterior pertenece
   a `accepted/after_action` (índice 3).
3. En índice 4, recargar una sola vez la URL actual del documento, manteniendo
   Page/contexto/CDP/proxy. Observar el resultado como
   `accepted/after_reload`.
4. Después de esa recarga, pedir una interpretación de intención `withdraw`.
   Solo con confirmación y control elegible revalidar y ejecutar como máximo un
   clic. Capturar `after_withdrawal/after_action` (índice 5).
5. En índice 6, recargar una sola vez la URL actual y capturar
   `after_withdrawal/after_reload`.
6. La acción aplicada prueba únicamente que terminó el clic. Ni aceptación ni
   retirada se declaran persistidas por el clic, la recarga, ausencia de
   cookies o desaparición del banner.

## Fallo cerrado y seguridad

- Si la captura inicial, la imagen o la decisión de aceptación falta, es
  ambigua, incierta o no aplicada, cerrar esta rama como incompleta; no pedir
  índices 3–6 ni fabricar atribuciones posteriores.
- Si aceptación se aplicó pero falla la observación o recarga esencial, no
  ejecutar retirada ni producir checkpoints dependientes.
- Si retirada falta, es incierta o no aplicada, no solicitar índice 6. El
  checkpoint previo puede quedar documentado como incompleto con causa
  concreta; la retirada no se infiere.
- Antes de cada acción, validar promptId, rama, índice y `requiredIntent`;
  el modelo no proporciona selectores, scripts, coordenadas, URL ni texto de
  navegación. Usar control accesible saneado y volver a comprobar unicidad,
  visibilidad, estado habilitado y nombre exacto en Chromium.
- No abrir ajustes granulares, cambiar toggles, rellenar campos, enviar
  formularios, ni ejecutar altas, pagos, publicaciones, borrados o acciones de
  cuenta. No enviar datos personales.
- No conservar bytes brutos fuera de memoria acotada. Limpiar imagen,
  snapshots y evidencia de control tras uso; cerrar CDP/Page/contexto una sola
  vez en éxito, fallo, deadline y aborto. Un fallo de cleanup falla la rama.
- Reutilizar la reserva compartida de 16 MiB por análisis, los límites del
  protocolo V2 y sus causas allowlisted. No convertir errores técnicos en
  cobertura completa ni omitir la causa concreta.

## Integración del protocolo

- Reutilizar atribuciones e índices V2 existentes (2–6); no añadir kinds de
  frame.
- Extender el resultado correlacionado `consent_action_result` para admitir
  `accept_all` solo en índice 2 y `withdraw` solo en índice 4. La autorización
  de rechazo permanece limitada a índices 0–1.
- El host acepta resultados de acción únicamente para un prompt vigente,
  decisión única y atribución exacta. Resultado duplicado, cruzado o sin
  decisión es error de protocolo.
- Checkpoints posteriores solo se aceptan después del resultado aplicado y
  del checkpoint anterior completo. En resultados no aplicados/inciertos se
  permite únicamente cierre parcial limpio.
- Mantener la correlación y estado de cada checkpoint en el host. La captura
  de hechos usa atribución del checkpoint que los produjo y respeta el ledger
  común.

## Criterios de aceptación

1. Pruebas TDD validan las transiciones válidas y rechazan índices,
   atribuciones, intents, promptIds, estados y resultados fuera de orden.
2. Runtime con dependencias simuladas prueba navegación inicial única,
   aceptación y retirada con un clic máximo cada una, dos recargas máximas,
   misma Page/contexto y orden exacto de publicación.
3. Casos negativos prueban prompt/imagen ausentes, decisión Luna incierta,
   controles obsoletos, duplicados o semánticamente incorrectos, acción
   incierta, fallo de captura/recarga, cuota, timeout, cancelación y cleanup.
   Ninguno fabrica un checkpoint dependiente.
4. La regresión del runtime de rechazo, codec, host, sesión y suites LAB pasa.
   Ejecutar build, typecheck y lint locales; verificar la integración disponible
   y registrar cualquier bloqueo de Docker. El contrato simulado no se presenta
   como captura Chromium real.
5. Tras verificar, documentar el comportamiento y límites terminados en `doc/`
   y retirar de `wanna-bes.md` únicamente el elemento efectivamente completado.
