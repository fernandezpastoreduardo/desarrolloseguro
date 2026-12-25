/**
 * Comprueba la entrada antes de pedir el análisis y explica el motivo del rechazo. Quien decide si vale es la
 * política canónica (core/hostname-policy); aquí solo se elige el mensaje.
 */
import {
  HOSTNAME_PERCENT_ENCODING_MESSAGE,
  HOSTNAME_RESERVED_SUFFIX_MESSAGE,
  normalizePublicAuditHostname,
} from "@desarrolloseguro/core/public-audit-hostname";
import { TARGET_ERROR_COPY } from "./copy/request-view-copy.js";
import { hostnameInputErrorCode } from "./public-audit-v2-hostname-input.js";
import { hostnameFromPastedAddress } from "./public-audit-v2-pasted-address.js";

export type TargetCheck = { ok: true; hostname: string } | { ok: false; message: string };

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/u;
const SINGLE_LABEL = /^[\p{L}\p{N}-]+$/u;

export function checkAuditTarget(input: string): TargetCheck {
  const candidate = hostnameFromPastedAddress(input);
  try {
    return { ok: true, hostname: normalizePublicAuditHostname(candidate) };
  } catch (error) {
    return { ok: false, message: explain(candidate, error) };
  }
}

function explain(candidate: string, error: unknown): string {
  const code = hostnameInputErrorCode(error);
  if (code === "hostname_percent_encoding") return HOSTNAME_PERCENT_ENCODING_MESSAGE;
  if (code === "hostname_reserved_suffix") return HOSTNAME_RESERVED_SUFFIX_MESSAGE;
  if (candidate === "") return TARGET_ERROR_COPY.empty;
  if (candidate.includes("@")) return TARGET_ERROR_COPY.credentials;
  if (/\s/u.test(candidate)) return TARGET_ERROR_COPY.spaces;
  if (isIpAddress(candidate)) return TARGET_ERROR_COPY.ipAddress;
  if (SINGLE_LABEL.test(candidate)) return TARGET_ERROR_COPY.missingEnding;
  return TARGET_ERROR_COPY.other;
}

function isIpAddress(candidate: string): boolean {
  if (candidate.startsWith("[") || candidate.split(":").length > 2) return true;
  try {
    return IPV4.test(new URL(`http://${candidate}`).hostname);
  } catch {
    return false;
  }
}
