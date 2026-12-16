import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1,
  resolvePublicAuditFindingCopyV1,
  resolvePublicAuditSummaryCopyV1,
} from "./public-audit-published-copy-v1.js";

describe("public audit published copy v1", () => {
  it("resolves summary codes through the versioned Spanish catalog", () => {
    expect(resolvePublicAuditSummaryCopyV1("confirmed_legal_violation")).toEqual({
      policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1,
      title: "Incumplimiento legal acreditado",
      description: "La evidencia del informe acredita una conducta vinculada a los preceptos legales citados.",
    });
  });

  it("uses reviewed descriptions for known findings", () => {
    expect(resolvePublicAuditFindingCopyV1("tracking_before_consent").title)
      .toBe("Seguimiento antes de una elección");
    const description = resolvePublicAuditFindingCopyV1("tracking_before_consent").description;
    expect(description).toContain("señal no acreditada");
    expect(description).not.toMatch(/vulnera|infracci[óo]n tipificada|LSSI/u);
  });

  it("does not reflect unknown or model-generated finding text", () => {
    const unknown = resolvePublicAuditFindingCopyV1("raw <script>model prose</script>");
    expect(unknown.title).toBe("Hallazgo sin descripción disponible");
    expect(JSON.stringify(unknown)).not.toContain("raw");
    expect(JSON.stringify(unknown)).not.toContain("model prose");
  });
});
