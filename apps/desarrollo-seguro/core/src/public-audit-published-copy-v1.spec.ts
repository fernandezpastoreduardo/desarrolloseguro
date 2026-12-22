import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
  PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1,
  removePublicAuditLegalConsequenceBlockV1,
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

  it("describes the legal tracker breach as an observed installation with its legal qualification, not as grave", () => {
    const description = resolvePublicAuditFindingCopyV1("tracking_storage_before_choice").description;
    expect(description).toContain("instalación observada");
    expect(description).toContain("Calificación legal: infracción leve, artículo 38.4.g de la LSSI.");
    expect(description).toContain("criterio interno");
    expect(description).toContain("La cuantía indicada corresponde al máximo legal previsto para este tipo de infracción, no a una sanción impuesta, y no se acumula automáticamente con otros hallazgos.");
    expect(description).toContain("La mera accesibilidad de una web desde España no resulta suficiente para determinarlo.");
    expect(description).not.toMatch(/acceso|vulnera|grave/iu);
  });

  it("includes the non-accumulation and Spanish-law applicability sentences in the shared legal block", () => {
    for (const code of ["tracking_storage_persists_after_reject", "tracking_storage_appears_after_reject"] as const) {
      const description = resolvePublicAuditFindingCopyV1(code).description;
      expect(description).toContain("La cuantía indicada corresponde al máximo legal previsto para este tipo de infracción, no a una sanción impuesta, y no se acumula automáticamente con otros hallazgos.");
      expect(description).toContain("La aplicación de este bloque requiere que resulte aplicable la legislación española. La mera accesibilidad de una web desde España no resulta suficiente para determinarlo.");
    }
  });

  it("publishes a fixed disclaimer that states a measured fact, not a sanction", () => {
    expect(PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1).toContain("no una resolución sancionadora");
    expect(PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1).toContain("artículo 22.2 de la LSSI");
    expect(PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1).toContain("perfil limpio");
  });

  it("keeps the full legal block in the published copy and separates the finding own text for presentation", () => {
    const published = resolvePublicAuditFindingCopyV1("tracking_storage_before_choice").description;
    expect(published.endsWith(` ${PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}`)).toBe(true);
    const own = removePublicAuditLegalConsequenceBlockV1(published);
    expect(own).toBe("Antes de cualquier elección de consentimiento, el navegador registró la instalación observada de cookies o almacenamiento de seguimiento de un proveedor de analítica, publicidad, mapas de calor o redes sociales. Esa instalación sin consentimiento incumple el artículo 22.2 de la LSSI.");
    expect(own).not.toContain("Calificación legal");
    expect(removePublicAuditLegalConsequenceBlockV1(own)).toBe(own);
  });

  it("removes the shared legal block from every legal finding and leaves non-legal copy untouched", () => {
    for (const code of ["tracking_storage_persists_after_reject", "tracking_storage_appears_after_reject"] as const) {
      const published = resolvePublicAuditFindingCopyV1(code).description;
      expect(published).toContain(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1);
      expect(removePublicAuditLegalConsequenceBlockV1(published)).not.toContain("Multa máxima legal");
    }
    const plain = resolvePublicAuditFindingCopyV1("tracking_before_consent").description;
    expect(removePublicAuditLegalConsequenceBlockV1(plain)).toBe(plain);
  });

  it("does not reflect unknown or model-generated finding text", () => {
    const unknown = resolvePublicAuditFindingCopyV1("raw <script>model prose</script>");
    expect(unknown.title).toBe("Hallazgo sin descripción disponible");
    expect(JSON.stringify(unknown)).not.toContain("raw");
    expect(JSON.stringify(unknown)).not.toContain("model prose");
  });
});

describe("public audit published copy v1: no notice unexempt cookies", () => {
  /** Lee la sección 4 del dictamen #10: párrafos de «Descripción jurídica» hasta «Descargo específico». */
  function dictamenLegalDescription(): { title: string; paragraphs: string[] } {
    const dictamen = readFileSync(
      new URL("../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-no-notice-cookies.md", import.meta.url),
      "utf8",
    );
    const section = dictamen.slice(dictamen.indexOf("## 4. Textos definitivos"), dictamen.indexOf("## 5. Reconocimiento visual"));
    const lines = section.split("\n").map((line) => line.trim());
    const at = (label: string): number => {
      const index = lines.indexOf(label);
      if (index === -1) throw new Error(`dictamen_label_missing:${label}`);
      return index;
    };
    const between = (start: number, end: number): string[] => lines.slice(start + 1, end).filter((line) => line.length > 0);
    return {
      title: between(at("Título del hallazgo:"), at("Descripción jurídica:")).join(" "),
      paragraphs: between(at("Descripción jurídica:"), at("Descargo específico:")),
    };
  }

  it("publishes the title and the legal description literally from the dictamen", () => {
    const copy = resolvePublicAuditFindingCopyV1("no_notice_unexempt_cookies_before_choice");
    const dictamen = dictamenLegalDescription();
    expect(copy.title).toBe(dictamen.title);
    expect(copy.description.split("\n\n")).toEqual(dictamen.paragraphs);
    expect(copy.description).not.toContain(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1);
  });

  it("keeps the amount the dictamen approved and adds no other figure", () => {
    const { description } = resolvePublicAuditFindingCopyV1("no_notice_unexempt_cookies_before_choice");
    expect(description).toContain("hasta 30.000 euros");
    expect(description).not.toMatch(/150\.000|20 M|4 %|Reglamento|RGPD/u);
  });
});
