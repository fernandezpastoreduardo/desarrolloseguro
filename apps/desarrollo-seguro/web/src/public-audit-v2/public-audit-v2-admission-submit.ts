import { HOSTNAME_PERCENT_ENCODING_MESSAGE, HOSTNAME_RESERVED_SUFFIX_MESSAGE } from "@desarrolloseguro/core/public-audit-hostname";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import { buildJobHref } from "./public-audit-v2-routes.js";

export type PublicAuditV2RequestApi = Pick<PublicAuditV2AdmissionApi, "requestAnalysis">;
export type SubmitResult = { ok: true; href: string } | { ok: false; message: string };

/** Pide el análisis y, si se admite, devuelve la URL de su vista de progreso. */
export async function submitAnalysisRequest(api: PublicAuditV2RequestApi, hostname: string): Promise<SubmitResult> {
  try {
    const admitted = await api.requestAnalysis(hostname);
    return { ok: true, href: buildJobHref(admitted.jobId, admitted.hostname, admitted.state === "complete" || admitted.state === "incomplete") };
  } catch (error) {
    return { ok: false, message: describeAdmissionError(error) };
  }
}

export function describeAdmissionError(error: unknown): string {
  const code = error instanceof PublicAuditV2AdmissionApiError ? error.code : "http_error";
  switch (code) {
    case "invalid_input": return "Escribe un dominio público válido.";
    case "hostname_percent_encoding": return HOSTNAME_PERCENT_ENCODING_MESSAGE;
    case "hostname_reserved_suffix": return HOSTNAME_RESERVED_SUFFIX_MESSAGE;
    case "unavailable": return "El análisis V2 todavía no está disponible.";
    case "capacity": return "Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos.";
    case "domain_unavailable": return "Este dominio no admite análisis.";
    case "too_many_pending": return describePending(error instanceof PublicAuditV2AdmissionApiError ? error.pending : undefined);
    case "rate_limited": return describeRateLimit(error instanceof PublicAuditV2AdmissionApiError ? error.retryAfterSeconds : undefined);
    default: return "No se pudo solicitar el análisis. Inténtalo de nuevo.";
  }
}

function describePending(pending: number | undefined): string {
  const tail = "Podrás pedir otro cuando termine uno de ellos.";
  return pending === undefined ? `Ya tienes varios análisis en marcha. ${tail}` : `Ya tienes ${pending} análisis en marcha. ${tail}`;
}

function describeRateLimit(seconds: number | undefined): string {
  if (seconds === undefined) return "Has hecho demasiadas solicitudes. Espera un momento.";
  const unit = seconds === 1 ? "segundo" : "segundos";
  return `Has hecho demasiadas solicitudes. Espera ${seconds} ${unit} y vuelve a intentarlo.`;
}
