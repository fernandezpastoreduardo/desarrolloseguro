import type { PublicAuditReport } from "../report/report-block.js";

type SourceKind = PublicAuditReport["sources"][number]["kind"];

/** Copy del bloque «De dónde sale lo que ves» (lámina UI-0, b160). */
export const SOURCES_COPY = {
  eyebrow: "Fuentes",
  title: "De dónde sale lo que ves",
  empty: "No se registraron fuentes externas para este informe.",
  openSource: "Abrir fuente",
  externalNotice: "Sitio externo: se abre fuera de DesarrolloSeguro.org.",
  otherReports: (hostname: string) => `Ver otros informes de ${hostname}`,
} as const;

export const SOURCE_KIND_LABEL: Readonly<Record<SourceKind, string>> = {
  legal_primary: "Fuente jurídica primaria",
  regulator_guidance: "Orientación de organismo regulador",
  technical_standard: "Estándar técnico",
  official_vendor_documentation: "Documentación oficial de proveedor",
  audited_entity_document: "Documento de la entidad auditada",
  independent_research: "Investigación independiente",
  auditor_measurement: "Medición del auditor",
};
