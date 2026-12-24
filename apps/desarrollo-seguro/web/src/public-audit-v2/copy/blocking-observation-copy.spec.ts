import { describe, expect, it } from "vitest";
import { BLOCKING_CAUSE_PLAIN } from "./blocking-observation-copy.js";

// Literales aprobados por el dictamen 26-27-28 (2026-12-24), apartado 28.1. Si cambian, se cambia el dictamen antes.
describe("Textos aprobados de «Qué faltó para calcular la nota» (dictamen 26-27-28, 28.1)", () => {
  it("consentimiento: causas con literal propio", () => {
    expect(BLOCKING_CAUSE_PLAIN.consent_browser_navigation_blocked).toBe(
      "No se pudo completar la observación del consentimiento porque la navegación no pudo finalizar.",
    );
    expect(BLOCKING_CAUSE_PLAIN.consent_browser_timeout).toBe(
      "No se pudo completar la observación del consentimiento porque se agotó el tiempo disponible.",
    );
    expect(BLOCKING_CAUSE_PLAIN.consent_browser_network_failed).toBe(
      "No se pudo completar la observación del consentimiento debido a un error de red.",
    );
    expect(BLOCKING_CAUSE_PLAIN.consent_browser_other_failure).toBe(
      "No se pudo completar la observación del consentimiento debido a otro fallo del navegador.",
    );
    expect(BLOCKING_CAUSE_PLAIN.consent_observation_failed).toBe("No se pudo completar la observación del consentimiento.");
  });

  it("cabeceras: los dieciséis literales aprobados", () => {
    expect(BLOCKING_CAUSE_PLAIN.headers_dns_resolution_failed).toBe("No se pudo resolver el nombre del servidor al solicitar las cabeceras.");
    expect(BLOCKING_CAUSE_PLAIN.headers_connection_failed).toBe("No se pudo conectar con el servidor al solicitar las cabeceras.");
    expect(BLOCKING_CAUSE_PLAIN.headers_broker_failed).toBe(
      "La petición de cabeceras no se completó debido a un fallo de la infraestructura de salida de la auditoría.",
    );
    expect(BLOCKING_CAUSE_PLAIN.headers_https_request_failed).toBe("La petición segura mediante HTTPS no obtuvo una respuesta utilizable.");
    expect(BLOCKING_CAUSE_PLAIN.headers_http_request_failed).toBe("La petición HTTP no obtuvo una respuesta utilizable.");
    expect(BLOCKING_CAUSE_PLAIN.headers_invalid_http_response).toBe("La respuesta del servidor no tenía un formato que se pudiera leer.");
    expect(BLOCKING_CAUSE_PLAIN.headers_response_size_limit_exceeded).toBe("La respuesta era más grande de lo que admite esta comprobación.");
    expect(BLOCKING_CAUSE_PLAIN.headers_redirect_limit_exceeded).toBe("Se alcanzó el número máximo de redirecciones que sigue esta comprobación.");
    expect(BLOCKING_CAUSE_PLAIN.headers_redirect_origin_not_observed).toBe("La comprobación no sigue una redirección a otro sitio.");
    expect(BLOCKING_CAUSE_PLAIN.headers_redirect_path_not_observed).toBe("La comprobación no sigue una redirección a otra ruta.");
    expect(BLOCKING_CAUSE_PLAIN.headers_tls_certificate_invalid).toBe("El certificado no pasó la validación al solicitar las cabeceras.");
    expect(BLOCKING_CAUSE_PLAIN.headers_tls_handshake_failed).toBe("No se pudo establecer la conexión cifrada al solicitar las cabeceras.");
    expect(BLOCKING_CAUSE_PLAIN.headers_transport_failed).toBe("La conexión no llegó a completar la petición de cabeceras.");
    expect(BLOCKING_CAUSE_PLAIN.headers_required_evidence_missing).toBe("La respuesta no incluía todas las cabeceras que mide esta comprobación.");
    expect(BLOCKING_CAUSE_PLAIN.headers_redirect_response_not_attributable).toBe(
      "Las cabeceras recibidas correspondían a una redirección y no podían atribuirse a la página final.",
    );
    expect(BLOCKING_CAUSE_PLAIN.headers_metadata_unavailable).toBe("No se pudieron obtener las cabeceras de la página.");
  });

  it("ningún texto de consentimiento afirma un bloqueo sin categoría acreditada", () => {
    expect(BLOCKING_CAUSE_PLAIN.consent_browser_navigation_blocked).not.toMatch(/bloquead/u);
  });
});
