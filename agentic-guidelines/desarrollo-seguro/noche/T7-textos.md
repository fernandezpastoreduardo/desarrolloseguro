# T7. Textos provisionales de la vista de error interno

Estado de todos los textos: **pendiente del abogado**. Viven en una constante única:
`apps/desarrollo-seguro/web/src/public-audit-v2/copy/analysis-failure-copy.ts`. Especificación:
[`public-audit-v2-internal-error-view.md`](../public-audit-v2-internal-error-view.md).

`<dominio>` y `<fase>` se sustituyen por el dominio analizado y el nombre llano de la fase, que ya estaba aprobado.

| Uso | Texto |
|---|---|
| Antetítulo | Análisis interrumpido |
| Título | No hemos podido terminar el análisis de <dominio> |
| Entrada | No has hecho nada mal. El análisis se paró por un problema técnico antes de llegar al final. |
| Título del recorrido | Hasta dónde llegó |
| Estado: fase terminada | Superado |
| Estado: fase fallida | Aquí se paró |
| Estado: fase posterior | No llegó a hacerse |
| Estado: sin dato | Sin información |
| Título de la explicación, con fase | Se paró en «<fase>» |
| Título de la explicación, sin fase | No sabemos en qué paso se paró |
| Explicación: localizar o visitar la web | No conseguimos abrir la web. Puede que no respondiera en ese momento o que el problema fuera nuestro. |
| Explicación: hacer mediciones | Las mediciones técnicas de la conexión no llegaron a terminar. |
| Explicación: anotar qué ocurre | Abrimos la web, pero no pudimos terminar de registrar qué carga y con quién se conecta. |
| Explicación: probar el aviso de cookies | No pudimos terminar de comprobar qué pasa con las cookies antes de elegir y después de rechazar. |
| Explicación: revisar lo observado | Recogimos los datos, pero no pudimos terminar de revisarlos. |
| Explicación: montar el informe | Hicimos las comprobaciones, pero no pudimos preparar o guardar el informe. |
| Explicación: sin fase | El análisis se interrumpió y no quedó registrado el paso. |
| Resultado | De este intento no hay informe ni nota, y no dice nada bueno ni malo sobre la web. |
| Botón | Reintentar |
| Botón mientras envía | Reintentando… |
| Ayuda del botón | Empezará un análisis nuevo de <dominio> desde el principio. |
| Enlace | Volver |
| Enlace secundario | Consultar historial |

Los mensajes de un reintento no admitido son los ya existentes de la solicitud (`describeAdmissionError`).
