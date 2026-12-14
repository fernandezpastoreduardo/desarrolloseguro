import { describe, expect, it } from "vitest";
import {
  EVIDENCE_LABELS,
  formatByteCount,
  formatEvidenceValue,
  getEvidenceLabel,
} from "./report-evidence-format.js";

describe("report evidence formatting", () => {
  it("keeps evidence labels and unknown-key fallback", () => {
    expect(EVIDENCE_LABELS.mobileFcpMs).toBe("Móvil · FCP");
    expect(getEvidenceLabel("responseTimeMs")).toBe("Tiempo de respuesta inicial");
    expect(getEvidenceLabel("tls10Accepted")).toBe("TLS 1.0 aceptado (versión obsoleta)");
    expect(getEvidenceLabel("tls11Accepted")).toBe("TLS 1.1 aceptado (versión obsoleta)");
    expect(getEvidenceLabel("unlistedEvidenceKey")).toBe("unlistedEvidenceKey");
  });

  it("formats decimal bytes and transfer values", () => {
    expect(formatByteCount(999)).toBe("999 bytes");
    expect(formatByteCount(1_000)).toBe("1.0 kB");
    expect(formatByteCount(1_234)).toBe("1.2 kB");
    expect(formatEvidenceValue(1_234, "responseBytes")).toBe("1234 bytes");
    expect(formatEvidenceValue(1_234, "mobileTransferBytes")).toBe("1234 bytes (1.2 kB)");
  });

  it("formats booleans, response times, and metric units", () => {
    expect(formatEvidenceValue(true, "certificateValid")).toBe("Sí");
    expect(formatEvidenceValue(false, "certificateValid")).toBe("No");
    expect(formatEvidenceValue(23, "responseTimeMs")).toBe("23 ms");
    expect(formatEvidenceValue(2_345, "mobileSpeedIndexMs")).toBe("2345 ms");
    expect(formatEvidenceValue(1_234, "desktopLcpMs")).toBe("1234 ms");
    expect(formatEvidenceValue(930, "mobileScore")).toBe("930/100");
    expect(formatEvidenceValue(1_234, "otherNumber")).toBe("1234");
  });

  it("formats CLS in es-ES with three decimals", () => {
    expect(formatEvidenceValue(12, "mobileClsMilli")).toBe("0,012");
    expect(formatEvidenceValue(1_234, "desktopClsMilli")).toBe("1,234");
  });

  it("renders missing-measurement masks and diagnostic strings", () => {
    expect(formatEvidenceValue(0, "mobileMissingMetricsMask")).toBe("ninguna");
    expect(formatEvidenceValue(5, "mobileMissingMetricsMask")).toBe("FCP, LCP");
    expect(formatEvidenceValue("browser_timeout", "mobileDiagnosticCode")).toBe("browser_timeout");
    expect(formatEvidenceValue("unclassified_code", "desktopDiagnosticCode")).toBe("unclassified_code");
  });

  it("translates known string evidence and preserves unknown values", () => {
    expect(formatEvidenceValue("TLSv1.3", "protocol")).toBe("TLS 1.3");
    expect(formatEvidenceValue("https", "finalScheme")).toBe("HTTPS");
    expect(formatEvidenceValue("unlisted_value", "unknownField")).toBe("unlisted_value");
    expect(getEvidenceLabel("probeErrorCode")).toBe("Código de error de sonda");
    expect(formatEvidenceValue("response_size_limit_exceeded", "probeErrorCode"))
      .toBe("response_size_limit_exceeded — Respuesta mayor al límite permitido");
  });
});
