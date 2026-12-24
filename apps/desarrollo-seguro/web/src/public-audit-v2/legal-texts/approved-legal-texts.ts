/**
 * Punto único de lectura de los textos jurídicos que la interfaz muestra literalmente (spec §5.1).
 * Solo reexporta: no redacta, resume ni transforma nada. El origen de cada texto sigue siendo su módulo.
 */
export {
  PUBLIC_AUDIT_ACCREDITED_FINDING_STATEMENT_V1,
  PUBLIC_AUDIT_AFTER_REJECT_INSTALLATION_TEXT_V1,
  PUBLIC_AUDIT_AFTER_REJECT_MEASUREMENT_PREFIX_V1,
  PUBLIC_AUDIT_AFTER_REJECT_OBSERVED_TEXT_V1,
  PUBLIC_AUDIT_AFTER_REJECT_TECHNOLOGY_PLACEHOLDER_V1,
  PUBLIC_AUDIT_AFTER_REJECT_UNCONFIRMED_PURPOSE_TEXT_V1,
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
  removePublicAuditLegalConsequenceBlockV1,
  resolvePublicAuditFindingCopyV1,
} from "@desarrolloseguro/core/public-audit-published-copy-v1";
export {
  LEGAL_RECTIFICATION_HREF_V1,
  LEGAL_RECTIFICATION_LEAD_V1,
  LEGAL_RECTIFICATION_LINK_TEXT_V1,
} from "../report/public-audit-report-legal-common-block.js";
export { FINDING_SEVERITY_LABEL, getLegalConductLabel } from "../report/public-audit-report-copy.js";
export { resolvePublicAuditModelAdvisoryCopyV2 } from "../report/public-audit-model-advisory-copy-v2.js";
