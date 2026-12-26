/**
 * Por qué una señal de Transparencia queda sin medir: causas cerradas, sin contenido de la página. Solo van al
 * diagnóstico interno (`public_transparency_unmeasured`); el informe no las publica.
 */
import { PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1, type PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import type { PublicAuditV2TransparencyUnread, PublicAuditV2TransparencyInput } from "./public-audit-v2-transparency-page.js";
import { PUBLIC_AUDIT_V2_PRIVACY_UNKNOWN_CAUSES, type PublicAuditV2PrivacyProbe } from "./public-audit-v2-transparency-privacy.js";
import type { PublicAuditV2TransparencyFailure } from "./public-audit-v2-transparency-stage.js";

export const PUBLIC_AUDIT_V2_TRANSPARENCY_UNMEASURED_CAUSES = [
  ...PUBLIC_AUDIT_V2_PRIVACY_UNKNOWN_CAUSES,
  "read_timeout", "read_failed", "input_read_timeout", "input_read_failed", "probe_timeout", "probe_failed",
  "document_check_failed", "interpret_failed", "not_observed_by_version", "controls_unread", "insufficient_evidence", "egress_unverified",
] as const;
type Cause = (typeof PUBLIC_AUDIT_V2_TRANSPARENCY_UNMEASURED_CAUSES)[number];
type DeclaredData = NonNullable<PublicAuditTransparencyMeasurementV1["declaredData"]>;
type Code = (typeof PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1)[number];
/** `TR-A1:clickable_control`. */
export type PublicAuditV2TransparencyUnmeasured = `${Code}:${Cause}`;

const NOT_OBSERVED: readonly Code[] = ["TR-B6", "TR-D1", "TR-D2"];
const INPUTS: Partial<Record<Code, readonly PublicAuditV2TransparencyInput[]>> = {
  "TR-A1": ["privacy_links"], "TR-A2": ["privacy_links"], "TR-B1": ["reject_wording"], "TR-B2": ["toggles"],
  "TR-C1": ["tc_string", "tcf_presence", "partners_wording"], "TR-C2": ["tc_string", "tcf_presence", "partners_wording"],
};
const PROBED: readonly Code[] = ["TR-A1", "TR-A2", "TR-B3"];

export type PublicAuditV2TransparencyTrace = {
  read: PublicAuditV2TransparencyFailure | null;
  probe: PublicAuditV2TransparencyFailure | null;
  interpretFailed: boolean;
  unread: readonly PublicAuditV2TransparencyUnread[];
  pageComplete: boolean;
  controlsRead: boolean;
  privacyProbe: PublicAuditV2PrivacyProbe | null;
  documentCheckFailed: boolean;
};

export function publicAuditV2TransparencyUnmeasured(
  measurement: PublicAuditTransparencyMeasurementV1,
  trace: PublicAuditV2TransparencyTrace,
): PublicAuditV2TransparencyUnmeasured[] {
  return measurement.signals.filter(({ state }) => state === "not_measured")
    .map(({ code }): PublicAuditV2TransparencyUnmeasured => `${code}:${causeOf(code, trace)}`);
}

export function isPublicAuditV2TransparencyUnmeasured(value: unknown): value is PublicAuditV2TransparencyUnmeasured {
  if (typeof value !== "string") return false;
  const [code, cause, ...rest] = value.split(":");
  return rest.length === 0 && (PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 as readonly string[]).includes(code!) &&
    (PUBLIC_AUDIT_V2_TRANSPARENCY_UNMEASURED_CAUSES as readonly string[]).includes(cause!);
}

export function isPublicAuditV2TransparencyUnmeasuredList(value: unknown): value is PublicAuditV2TransparencyUnmeasured[] {
  return Array.isArray(value) && value.length <= PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.length &&
    value.every(isPublicAuditV2TransparencyUnmeasured);
}

type State = PublicAuditTransparencyMeasurementV1["signals"][number]["state"];
/**
 * Con la salida del proxy sin verificar solo vale lo que se llegó a ver. Lista cerrada de lo que se conserva: todo lo
 * demás concluye por una ausencia (falta el enlace, la respuesta, el rechazo, la casilla o los socios).
 */
const SEEN: Partial<Record<Code, readonly State[]>> = {
  "TR-A1": ["not_detected"], "TR-A2": ["not_detected"], "TR-A3": ["not_detected"], "TR-A4": ["not_detected"],
  "TR-B1": ["not_detected"], "TR-B2": ["detected"], "TR-B4": ["not_detected"],
  "TR-B5": ["not_detected"], "TR-B6": ["not_applicable"], "TR-C1": ["detected"], "TR-C2": ["detected"],
};

export function publicAuditV2TransparencyWithoutAbsences(
  measurement: PublicAuditTransparencyMeasurementV1,
  unmeasured: readonly PublicAuditV2TransparencyUnmeasured[],
): { transparency: PublicAuditTransparencyMeasurementV1; transparencyUnmeasured: PublicAuditV2TransparencyUnmeasured[] } {
  const dropped = new Set(measurement.signals
    .filter(({ code, state }) => state !== "not_measured" && !SEEN[code]?.includes(state))
    .map(({ code }) => code));
  return {
    transparency: {
      ...measurement,
      ...(measurement.declaredData === undefined ? {} : { declaredData: declaredWithoutAbsences(measurement.declaredData) }),
      signals: measurement.signals.map((signal) => dropped.has(signal.code) ? { code: signal.code, state: "not_measured" } : signal),
    },
    transparencyUnmeasured: [...unmeasured, ...[...dropped].map((code) => `${code}:egress_unverified` as const)],
  };
}

/** Los datos reconocidos se vieron; «no reconocido» y «no aplica» concluyen por una ausencia y no valen. */
function declaredWithoutAbsences(declared: DeclaredData): DeclaredData {
  return declared.status === "declared" || declared.status === "unreadable" ? declared
    : { status: "unreadable", reason: "read_error", sourcesRead: [], sourcesNotRead: [], items: [] };
}

function causeOf(code: Code, trace: PublicAuditV2TransparencyTrace): Cause {
  if (trace.interpretFailed) return "interpret_failed";
  if (NOT_OBSERVED.includes(code)) return "not_observed_by_version";
  if (trace.read !== null) return `read_${trace.read === "error" ? "failed" : "timeout"}`;
  const unread = trace.unread.find(({ input }) => INPUTS[code]?.includes(input));
  if (unread !== undefined) return unread.failure === "error" ? "input_read_failed" : "input_read_timeout";
  if (PROBED.includes(code) && trace.probe !== null) return trace.probe === "error" ? "probe_failed" : "probe_timeout";
  if (code === "TR-A1" && trace.privacyProbe?.outcome === "unknown") return trace.privacyProbe.cause;
  if (code === "TR-A2" && trace.documentCheckFailed) return "document_check_failed";
  if (!trace.pageComplete) return "page_incomplete";
  return trace.controlsRead ? "insufficient_evidence" : "controls_unread";
}
