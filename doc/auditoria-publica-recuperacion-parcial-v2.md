# Recuperación parcial de recursos LAB V2

## Validación de recursos por separado

Un timeout o error de Docker puede ocurrir después de que el daemon haya creado
una network o un container pero antes de que la CLI devuelva su ID. Para
reconciliar ese estado sin tratar una parte como el conjunto completo, el LAB
V2 valida individualmente los recursos recuperados por su nombre e inspección:

- Una network `fixture-network` o `browser-network` debe coincidir con el plan:
  ID completo, nombre y labels run/role exactas, bridge local, `internal`, sin
  peers, IPv6 apagado y subnet/gateway reservados.
- Un fixture o proxy debe coincidir con el plan en ID/nombre/labels, imagen
  digest, estado `created`, IP reservada, endpoint aún no conectado, puertos,
  Entrypoint/Cmd, hardening, mounts y variables de entorno.
- El resultado solo contiene una proyección allowlisted. No incluye el objeto
  Docker raw, valores arbitrarios de entorno ni rutas de certificados.
- Un recurso individual validado sirve para el manifest de recuperación y
  cleanup; nunca sustituye el recibo conjunto `support-created`, que requiere
  las dos networks y ambos containers inspeccionados y coherentes.

Estos inspectores no crean ni eliminan recursos. El coordinador LAB que
reconcilia respuestas ambiguas y compone el manifest todavía está pendiente.
