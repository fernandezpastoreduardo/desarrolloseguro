/** Copy del bloque «Seguridad de la conexión» (lámina UI-0 aprobada, bloque 130). */
export const CONNECTION_SECURITY_COPY = {
  id: "connection-security",
  eyebrow: "La conexión",
  title: "Seguridad de la conexión",
  meaning: "Comprobamos que la web usa una conexión cifrada y que protege a quien la visita con ajustes técnicos básicos.",
  technicalSummary: "Detalle técnico: cabeceras y TLS",
  /** Qué comprueba cada medición, en lenguaje llano (los códigos solo van en el detalle técnico). */
  checks: {
    "DS-DNS-01": "Que el nombre de la web se localiza (DNS)",
    "DS-TLS-01": "Que el certificado de la conexión cifrada es válido para este nombre",
    "DS-HTTP-01": "Que el servidor responde a la petición de la página",
    "DS-HDR-01": "Que la web envía ajustes de protección al navegador (cabeceras)",
  },
  noPublishedMeasurements: "No hay mediciones publicadas para esta fase.",
} as const;
