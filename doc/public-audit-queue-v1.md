# Cola de solicitudes de auditoría pública

La primera versión de la cola guarda las solicitudes públicas de forma separada
de la cola de certificaciones. Cada trabajo tiene un identificador de análisis,
hostname, URL normalizada, estado y progreso limitado a etapas y códigos
conocidos. Para un hostname nuevo registra una fila pública `on_demand`, con
límite de 1000 hosts. Si el host ya existe y no está excluido, la solicitud
pública no modifica su inscripción, perfil ni certificación. Los hosts dados
de baja se rechazan.

Los estados visibles son `queued`, `running`, `complete`, `incomplete` y
`failed`. Los trabajos en ejecución usan una lease con token para que un worker
obsoleto no pueda renovar el trabajo o publicar su resultado. El estado terminal
incluye el código público de error cuando corresponda y las referencias al run
y al informe cuando se generen. Para `complete` e `incomplete`, el run asociado
al trabajo debe coincidir con `runId` del informe persistido; el guardado del
informe y el estado terminal comparten una transacción. Solo esos estados
pueden exponer `reportId`; `failed` conserva causa y etapa sin informe.
`startedAt` permanece vacío mientras está en cola, se fija al primer claim y
se conserva al completar o fallar el análisis y también mientras una lease
expirada devuelve el trabajo a `queued` para reintento. Durante esa espera no
hay progreso activo; el siguiente claim reanuda el mismo análisis con un run
nuevo. El rol público no ejecuta la finalización terminal genérica: usa una
función restringida para fallo y el publisher atómico para éxito.

La API solo puede admitir solicitudes y consultar estado mediante un lector que
requiere hostname e id y devuelve progreso filtrado a etapa/código. No tiene
lectura directa de la tabla. El worker de certificación no puede reclamar ni
modificar trabajos públicos. El rol `ds_public_worker` tiene permiso para las
operaciones de lease y guardar el informe publicado, sin acceso DML directo a
las tablas. La ruta HTTP y el proceso worker dedicado se conectarán en pasos
posteriores; esta migración no activa tráfico nuevo.
