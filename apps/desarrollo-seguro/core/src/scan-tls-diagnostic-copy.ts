const TLS_PROBE_ERROR_LABELS: Readonly<Record<string, string>> = {
  dns_resolution_failed: "no se pudo resolver el dominio",
  connection_failed: "no se pudo completar la conexión",
  broker_failed: "el servicio de medición no respondió",
  request_aborted: "la prueba se interrumpió",
  request_timeout: "se agotó el tiempo de espera",
  response_size_limit_exceeded: "la respuesta superó el límite permitido",
  https_request_failed: "falló la solicitud HTTPS",
  http_request_failed: "falló la solicitud de prueba",
  invalid_http_response: "se recibió una respuesta no válida",
  redirect_limit_exceeded: "se superó el límite de redirecciones",
  redirect_origin_not_allowlisted: "la redirección salió del dominio permitido",
  redirect_path_not_allowlisted: "la redirección salió de la ruta permitida",
  tls_certificate_invalid: "el certificado no pasó la comprobación",
  tls_handshake_failed: "el servidor rechazó la negociación de cifrado",
  transport_failed: "se produjo un error de transporte",
};

export function getTlsProbeErrorLabel(code: string): string {
  return TLS_PROBE_ERROR_LABELS[code] ?? "la prueba no pudo completarse";
}
