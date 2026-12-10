# Configuración opcional del socket bridge de captura pública v1

El coordinador reconoce tres variables opcionales:

- `DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_SOCKET`: ruta absoluta del socket bridge.
- `DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_UID`: UID esperado, entero no negativo.
- `DS_PUBLIC_AUDIT_CAPTURE_BRIDGE_GID`: GID esperado, entero no negativo.

Si las tres variables faltan, el estado del bridge es `disabled`. Si están
presentes y son válidas, el estado es `configured`; la ruta debe diferir de la
ruta del socket genérico del coordinador. Una configuración parcial o inválida
produce el estado `invalid` y el diagnóstico allowlisted
`public_audit_capture_bridge_configuration_invalid`. Ese estado no invalida la
configuración genérica del coordinador.

Esta entrega solo interpreta la configuración. No enlaza ni valida un socket
real, no establece permisos de filesystem ni modifica Compose. **El socket y
este estado de configuración aún no están conectados al listener o entrypoint
de producción.** No hay captura productiva habilitada por este incremento.
