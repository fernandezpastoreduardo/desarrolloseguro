import type { PublicAuditReport } from "../report/report-block.js";

type SourceKind = PublicAuditReport["sources"][number]["kind"];

/** Copy del bloque «De dónde sale lo que ves» (lámina UI-0, b160). */
export const SOURCES_COPY = {
  eyebrow: "Fuentes",
  title: "De dónde sale lo que ves",
  empty: "No se registraron fuentes externas para este informe.",
  openSource: "Abrir fuente",
  externalNotice: "Sitio externo: se abre fuera de DesarrolloSeguro.org.",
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

/**
 * Metadatos del catálogo de fuentes que se guardan en inglés (lista del abogado, INF6-3; provisionales). Un valor que no
 * esté aquí se muestra tal como viene.
 */
export const SOURCE_REVISION_LABEL: Readonly<Record<string, string>> = {
  "OJ L 119, 4 May 2016": "DOUE L 119, 4 de mayo de 2016",
  "Consolidated text; informational consolidation": "Texto consolidado; consolidación de carácter informativo",
  "Consolidated text; last update published 2025-01-23; informational consolidation":
    "Texto consolidado; última actualización publicada el 23 de enero de 2025; consolidación de carácter informativo",
  "Guide updated May 2024": "Guía actualizada en mayo de 2024",
};

export const SOURCE_LICENSE_LABEL: Readonly<Record<string, string>> = {
  "not-stated-by-publisher": "El editor no la indica",
};
