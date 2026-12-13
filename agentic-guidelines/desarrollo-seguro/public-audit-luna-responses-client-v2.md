HTML, texto libre de páginas ni instrucciones derivadas de la evidencia.
- No habilita herramientas remotas, navegación del proveedor, chaining de respuestas, `previous_response_id` ni visión.
- Rechaza redirecciones HTTP, errores de proveedor, refusal, respuestas incompletas, JSON inválido y DTOs ajenos al contrato V2. Los errores expuestos no contienen clave, cuerpo de proveedor ni entrada.
- La petición y la lectura de respuesta comparten cancelación y timeout. La respuesta se limita por bytes declarados y bytes realmente leídos; el cuerpo excedido se cancela.
- La clave se recibe por dependencia en memoria y solo aparece en `Authorization`; no se registra.
- El timeout y el límite de respuesta son configurables dentro de máximos conservadores. No representa el presupuesto global del análisis; el processor debe aplicar su deadline y gasto total.

## Aceptación

- Pruebas Worker cubren proyección saneada, URL fija, headers, modelo, estado sin almacenamiento, ausencia de herramientas, respuesta terminal V2, errores, límites, cancelación y timeout.
- Pruebas Core V2, build y typecheck pasan; el cliente conserva intacto el contrato y comportamiento V1.
- El cliente no afirma integración end-to-end ni ejecución de solicitudes terminales.
