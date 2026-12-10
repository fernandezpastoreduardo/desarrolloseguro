# Recheck determinista solicitado por Luna v1

## Alcance del incremento T10-I2

Atender una única solicitud `recheck_control` usando el observador de red
determinista existente. No dejar que Luna seleccione URL, método, path, headers,
payload ni datos de conexión. El broker devuelve la observación saneada al
caller; no hace una segunda inferencia ni se integra aún en jobs o informes.

## Contrato de autorización

- Revalidar la respuesta completa de Luna con `parsePublicAuditLunaResponseV1`
  contra el run y registro de fuentes exactos antes de cualquier red.
- Solo aceptar los controles `DS-DNS-01`, `DS-TLS-01`, `DS-TLS-02`,
  `DS-HTTP-01` y `DS-HDR-01`; el parser fija hostname a un origen/destino/salto
  ya observado y fase a una fase del contrato.
- Llamar a una operación fija por control: DNS lookup; TLS HEAD; sondas TLS
  configuradas; HTTP GET; o lectura saneada de cabeceras/contadores. Path fijo
  `/`. No reintentar ni ejecutar control adicional.
- La fase se conserva como etiqueta del run; los controles de red sin estado de
  navegador no se convierten por ello en prueba de consentimiento.
- Solo devolver campos deterministas allowlisted, contadores y causa
  categórica. Filtrar cualquier campo adicional del observador, IP, URL, body,
  cabeceras crudas, cookies, secretos o excepciones.
- Cada recheck queda dentro del presupuesto ya fijado por el protocolo de
  transporte: 24 solicitudes y 2 MiB. La composición productiva debe además
  descontar estos bytes de la cuota total de captura del análisis.
- Sin solicitud devuelve `no_request`; source/visual requests devuelven
  `unsupported_request`; cancelación evita comenzar o se transmite.
- El recheck no modifica ni sobrescribe observaciones iniciales. La asociación
  de la nueva evidencia al contrato de run y su posible segunda interpretación
  se reserva para un incremento de composición/persistencia.

## Aceptación TDD

1. El test falla antes de implementar el broker.
2. Cada control permitido llama únicamente a su operación fija con host
   validado, path `/`, phase etiquetada y la misma señal.
3. Sin solicitud, solicitud de otro tipo, respuesta malformada, host/fase
   inválidos y cancelación no causan red.
4. Evidencia con claves arbitrarias/valores complejos se filtra o se rechaza;
   no se exponen bytes, IP, headers, URL, error ni excepción libre.
5. Resultado vacío/fallido conserva estado no concluyente y causa concreta; no
   se sustituye por éxito.
6. No añade dependencias, no cambia controles originales ni auditoría privada.
   Suite Worker, typecheck, lint y Sonar pasan; el comportamiento final se
   documenta en `doc/`.

## Fuera de alcance

Construcción de una segunda entrada Luna con esa evidencia, persistencia,
composición de job, contabilidad global de bytes, scoring y presentación.
