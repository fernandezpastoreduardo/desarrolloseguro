# Respuesta restringida de Luna v1

## Alcance de T10-A

Definir y validar la forma de una respuesta de Luna sin seleccionar ni invocar
un proveedor de modelos. El parser recibe el run público ya validado junto con
las fuentes de su registro versionado. No crea prompts ni transmite datos.

Luna puede devolver hallazgos estructurados ya definidos por
`public-audit-findings-v1` y solicitar como máximo una acción para el siguiente
ciclo de investigación. No puede emitir texto libre, URLs, consultas de red,
payloads, datos de página, secretos ni instrucciones ejecutables.

## Solicitudes de herramientas permitidas

1. `recheck_control`: solicita repetir `DS-DNS-01`, `DS-TLS-01`, `DS-TLS-02`,
   `DS-HTTP-01` o `DS-HDR-01` para una fase de consentimiento y un hostname ya
   observado en el run (origen, destino final o salto de redirección). La
   ejecución posterior sigue el control determinista y las barreras de T04;
   este contrato no resuelve DNS ni abre conexiones.
2. `retrieve_registered_source`: solicita una fuente mediante su `sourceRef` y
   versión exactos, ya incluidos en el run. No acepta una URL ni permite
   descubrir destinos. La recuperación debe cumplir las reglas de fuentes y
   egress antes de integrarse en un runtime.
3. `inspect_consent_ui`: propuesta sin argumentos para leer solo la captura de
   pantalla y el árbol accesible filtrado de la fase inicial del mismo run. Su
   parser específico y límites están en
   [`public-audit-luna-consent-ui-tool-v1.md`](public-audit-luna-consent-ui-tool-v1.md).
   Hasta que se implemente y valide el broker, la ruta actual responde
   `unsupported_request`; no se anuncian ni transmiten estos datos a Luna.

`toolRequest: null` significa que Luna no necesita otra comprobación. Solo se
acepta una solicitud por respuesta; el límite total de ciclos, llamadas,
tokens y tiempo se fija al implementar el orquestador y medirse en T14.

## Validación

- Reconstruir la salida desde una lista exacta de campos; rechazar datos
  adicionales y solicitudes múltiples.
- Validar hallazgos con el parser existente contra evidencias observadas y
  fuentes del mismo run. Candidatos no se convierten en hechos acreditados.
- Limitar controles a la lista determinista anterior, fases al contrato de run
  y hostnames al conjunto observado en la cadena de redirección.
- Resolver `retrieve_registered_source` contra la instantánea exacta usada por
  la ejecución, comprobando también la versión.
- Las solicitudes no transportan argumentos arbitrarios; el worker debe
  volver a validar permisos, destino y límites al ejecutarlas.
- Esta validación acota los efectos aunque la evidencia o documentos contengan
  instrucciones maliciosas. No se considera que el prompt por sí solo sea una
  defensa contra prompt injection.

## Aceptación y límites

1. TDD demuestra una respuesta válida con hallazgos y cada solicitud permitida.
2. Se rechazan URLs/hosts no observados, controles desconocidos, fases
   inválidas, refs/versiones de fuente fuera del run, hallazgos con evidencia
   huérfana, texto libre, secretos, campos extra y más de una solicitud.
3. La forma resultante no contiene cuerpos, texto del sitio, credenciales,
   cookies ni rutas de custodia.
4. No añade dependencias, transporte de IA, llamadas de herramientas,
   persistencia, API ni cambios a auditoría privada.
5. Suite Core, typecheck, lint y build pasan; el resultado humano terminado se
   documenta en `doc/`.

## Pendiente para T10 completo

El proveedor/modelo de producción sigue sin estar identificado. Después de
esa decisión faltan la construcción de entrada saneada, el adaptador de modelo,
límites operativos medidos, ejecución brokered de herramientas, custodia de
inputs/outputs y pruebas adversariales del flujo completo.
