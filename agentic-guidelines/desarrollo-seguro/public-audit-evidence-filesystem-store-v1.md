# Adaptador de archivos para evidencia pública v1

> **Estado del piloto:** el adaptador permanece fuera del recorrido de
> producción y se aplaza a la fase de custodia persistente. El piloto sigue
> [`public-audit-ephemeral-evidence-v1.md`](public-audit-ephemeral-evidence-v1.md)
> y no almacena tráfico original.

## Alcance del incremento T08-D

Implementar el almacenamiento local de un candidato ya admitido por T08-C.
Este adaptador no captura tráfico, no clasifica contenido, no sirve lecturas,
no crea un servicio/socket, no decide si el host está cifrado y no activa
custodia en producción. Solo el proceso aislado de custodia podrá construirlo
al completar la integración.

## Contrato de almacenamiento

- El root se configura con una ruta absoluta existente. El adaptador falla si
  no es un directorio real, es symlink o no tiene modo `0700`; nunca crea un
  destino alternativo ni usa rutas del payload.
- El único método de producto es `store(admittedArtifact)`. Rechaza referencias
  UUID inválidas o candidato no admitido. No expone `get`, `list`, stream ni
  rutas físicas.
- Cada objeto se guarda en `<root>/<runUUID>/<evidenceRef>/` con `body` y
  `metadata.json`. Directorios `0700`; bytes y metadata `0600`. El grupo humano
  no obtiene permiso de filesystem directo: solo autoriza la herramienta
  auditada privilegiada definida en otro incremento. Nombres y ubicaciones se
  derivan solo de UUID validados. El sidecar contiene campos
  permitidos del artefacto y `expiresAt` exacto a 30 días; no contiene query,
  URL, cabeceras, nombre de fichero ni texto sensible.
- Cada artefacto y su sidecar se escriben en un directorio temporal con UUID
  generado localmente. Tras validar longitud, SHA-256 y metadata, el directorio
  se publica con un rename atómico dentro del mismo root. Un fallo limpia el
  temporal. Un `evidenceRef` ya existente nunca se sobrescribe.
- Antes de aceptar una escritura, el adaptador reconstruye el uso del run a
  partir de los objetos persistidos. Rechaza symlinks, sidecars desconocidos,
  hashes/longitudes inconsistentes, referencias inválidas y artefactos
  incompletos; no corrige silenciosamente corrupción.
- La suma de longitudes reales almacenadas por run no puede superar 16 MiB.
  Las escrituras concurrentes del mismo run se serializan dentro de la
  instancia del adaptador. Un rechazo por cuota no modifica objetos existentes.
  El servicio de custodia debe asegurar una sola instancia escritora por host.
- La salida contiene solo metadata validada; no devuelve bytes ni rutas. Los
  originales permanecen privados. La lectura auditada y el borrado se definen
  en incrementos posteriores.

## Aceptación T08-D

1. TDD cubre escritura/lectura de prueba en `tmpdir`, persistencia de uso tras
   recrear el adaptador, hashes y longitud, permisos y rutas derivadas de UUID.
2. Pruebas demuestran fallo ante root ausente, symlink, modo inseguro,
   referencias inválidas, candidato no admitido, duplicados, symlinks internos,
   metadata corrupta y cuerpos incompletos.
3. Pruebas concurrentes demuestran que la cuota 16 MiB nunca se supera y que
   las escrituras rechazadas dejan intacta la evidencia previa.
4. Fallos durante escritura o publish eliminan staging sin reemplazar objetos
   completos.
5. Pruebas verifican vencimiento exacto de 30 días y ausencia de URL, bytes o
   secretos en la metadata.
6. El paquete worker supera tests, contratos, typecheck, lint y build; el
   recorrido LAB-04 y las puertas de SonarQube siguen pasando.
7. El adaptador no se conecta a Compose/API/Luna ni anuncia persistencia de
   producción; eso requiere completar el proceso de custodia y el preflight del
   host.

## Límites

Los tests locales usan un directorio temporal no cifrado y solo demuestran la
lógica del adaptador. No acreditan el volumen cifrado, el grupo Linux del host,
la herramienta de lectura, el canal worker-custodian ni la retención desplegada.
