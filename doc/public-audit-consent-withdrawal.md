# Retirada del consentimiento en la observación pública

La fase pública de aceptación comprueba también si la persona puede retirar después el consentimiento. La comprobación continúa en el mismo contexto aislado y usa el mismo proxy de salida restringida.

El observador abre controles visibles de preferencias, desactiva únicamente categorías que puede relacionar con el catálogo local de proveedores, guarda desde un control seguro del CMP y recarga. Solo informa retirada persistente cuando los toggles reconocidos se ven apagados después de esa recarga. No deduce el resultado por la ausencia de cookies o por la desaparición del aviso.

La evidencia añadida es opcional para respuestas históricas. Las nuevas observaciones registran etapa, código de causa, número de acciones y snapshots saneados. Si faltan controles, hay toggles desconocidos, la acción no es segura o el estado no puede verificarse, el resultado queda como `unknown`; sin consentimiento inicial, queda como `not_applicable`.

La inspección no envía formularios, altas, pagos ni datos personales. No almacena valores de cookies o almacenamiento. Esta fase describe una comprobación técnica del CMP; no constituye una certificación ni captura cuerpos de respuestas.
