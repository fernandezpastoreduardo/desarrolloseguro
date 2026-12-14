# Enrutador de investigación acotada de Luna

`createPublicAuditLunaInvestigationFlowV1` realiza un análisis inicial y
despacha, si existe, la única solicitud estructurada hacia el broker
correspondiente:

- **Fuente registrada:** una lectura; si se recupera, una reinterpretación
  terminal con el extracto como dato no confiable. El texto de la fuente no se
  devuelve al caller.
- **Recheck:** una observación determinista; si aporta resultado utilizable,
  una reinterpretación terminal con los campos permitidos.
- **Interfaz de consentimiento:** captura e inferencia visual limitadas al
  viewport inicial, sin acciones sobre el sitio.
- **Sin solicitud:** termina tras la respuesta inicial.

No se ejecuta una herramienta de la respuesta final. Las ramas no combinan
lecturas, rechecks y visión en el mismo análisis. El resultado informa estado y
causas categóricas. Si la respuesta final solicita otra herramienta, el
resultado la marca como pendiente y no ejecutada.

El dispatcher limita la cantidad de llamadas, pero no define un deadline global;
sus clientes tienen timeouts propios y la futura composición productiva debe
imponer el plazo del job. La captura visual enmascara controles editables y
sanea los nodos accesibles; la imagen enviada a OpenAI todavía incluye el resto
del viewport público y no redacciona píxeles. La imagen no se guarda.

Cada recheck queda limitado a 24 solicitudes y 2 MiB. La composición del análisis
aún no descuenta ese consumo de la cuota total de captura de 16 MiB, por lo que
este enrutador no se puede activar en producción hasta añadir ese presupuesto
agregado junto con el deadline del job.

El flujo no persiste observaciones ni calcula una nota y aún no está conectado
al worker productivo.

Contrato de agente:
[`public-audit-luna-investigation-flow-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-investigation-flow-v1.md).
