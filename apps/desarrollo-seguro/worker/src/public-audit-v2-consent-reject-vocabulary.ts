/**
 * Vocabulario cerrado del localizador de rechazo V2. Cada cambio exige decisión expresa y, para identificadores DOM,
 * cita de la documentación del proveedor en la spec (`public-audit-v2-consent-reject-observation.md`).
 */
import type { PublicAuditV2ConsentControlRole } from "./public-audit-v2-consent-control-candidates.js";
import { PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES } from "./public-audit-v2-consent-control-candidates.js";
import { REJECT_TRANSLATIONS } from "./public-audit-v2-consent-translations.js";

export const PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES = [
  // es
  "Rechazar",
  "Rechazar todo",
  "Rechazar todas",
  "Rechazar todas las cookies",
  "Rechazar cookies",
  "Rechazar opcionales",
  "Rechazar cookies opcionales",
  "Denegar",
  "Denegar todo",
  "No acepto",
  "Solo necesarias",
  "Solo las necesarias",
  "Solo cookies necesarias",
  "Solo cookies esenciales",
  "Rechazar no esenciales",
  "Continuar sin aceptar",
  // en
  "Reject",
  "Reject all",
  "Reject all cookies",
  "Decline",
  "Decline all",
  "Refuse",
  "Refuse all",
  "Deny",
  "Deny all",
  "Necessary only",
  "Only necessary",
  "Only essential cookies",
  "Continue without accepting",
  // fr
  "Refuser",
  "Refuser tout",
  "Tout refuser",
  "Refuser les cookies",
  "Uniquement les cookies nécessaires",
  "Continuer sans accepter",
  // de
  "Ablehnen",
  "Alle ablehnen",
  "Alle Cookies ablehnen",
  "Nur notwendige",
  "Nur notwendige Cookies",
  "Nur erforderliche Cookies",
  // it
  "Rifiuta",
  "Rifiuta tutto",
  "Rifiuta tutti",
  "Rifiuta tutti i cookie",
  "Solo necessari",
  "Solo cookie necessari",
  "Continua senza accettare",
  // pt
  "Rejeitar",
  "Rejeitar tudo",
  "Rejeitar todos",
  "Rejeitar todos os cookies",
  "Recusar",
  "Recusar tudo",
  "Apenas necessários",
  "Continuar sem aceitar",
  // ca/va, gl, eu y repaso de en, fr y pt
  ...REJECT_TRANSLATIONS,
] as const;

/** Identificadores DOM exactos de CMP conocidos (ver spec para las fuentes de cada uno). */
export const PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS = [
  "onetrust-reject-all-handler",
  "CybotCookiebotDialogBodyButtonDecline",
] as const;

/** Roles compartidos con el resto de controles de consentimiento (ver `public-audit-v2-consent-control-candidates.ts`). */
export const PUBLIC_AUDIT_V2_REJECT_CONTROL_ROLES = PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES;

export type PublicAuditV2RejectControlRole = PublicAuditV2ConsentControlRole;
