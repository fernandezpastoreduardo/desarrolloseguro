/** Copy del bloque «Datos y destinatarios» (lámina UI-0 aprobada, bloque 70). */
export const DATA_FLOWS_COPY = {
  id: "data-flows",
  eyebrow: "Hacia dónde van",
  title: "Datos y destinatarios",
  meaning: "Anotamos las conexiones que hizo el navegador. No sabemos qué hizo cada empresa con ellas.",
  recipientDefinition: "Un destinatario es el servidor, y la empresa que lo gestiona, al que llega una conexión del navegador.",
  noFlows: "No hay conexiones publicables para mostrar.",
  unattributedDestination: "Servicio, empresa y jurisdicción no verificados.",
  attributionKindLabels: { service: "Servicio", organization: "Empresa", jurisdiction: "Jurisdicción" },
  technicalSummary: "Detalle técnico: evidencia pública resumida",
  technicalPrivacyNote: "Los payloads, valores de cookies y contenido de formularios no se publican.",
} as const;
