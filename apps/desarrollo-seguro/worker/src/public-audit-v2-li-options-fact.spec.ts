import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS, projectPublicAuditV2LiFact } from "./public-audit-v2-li-options-fact.js";
import { readPublicAuditV2LiPanel, type PublicAuditV2LiPanelPage } from "./public-audit-v2-li-options-panel-reader.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";

const ACTIVE: PublicAuditV2LiPanelReading = { status: "measured", options: [{ semantics: "direct", state: "active" }] };
const INACTIVE: PublicAuditV2LiPanelReading = { status: "measured", options: [{ semantics: "direct", state: "inactive" }] };
const UNREADABLE: PublicAuditV2LiPanelReading = { status: "not_evaluable", reason: "state_unreadable" };

describe("projectPublicAuditV2LiFact", () => {
  it("publishes the approved initial text for an active option observed in a clean F0 (A1, A6)", () => {
    const fact = projectPublicAuditV2LiFact({ phase: "F0", reading: ACTIVE, cleanContext: true });
    expect(fact.publication).toEqual({
      status: "publishable",
      blockTitle: "Opciones de interés legítimo activas tras rechazar el consentimiento",
      text: "En el estado inicial del mecanismo de consentimiento se han observado una o más opciones de interés legítimo activadas por defecto. Este estado no acredita por sí solo la ejecución efectiva de los tratamientos asociados.",
    });
    expect(fact.publication.status === "publishable" && fact.publication.text).toBe(PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.initialFact);
  });

  it("never says «por defecto» when the F0 context was not clean (A6)", () => {
    const fact = projectPublicAuditV2LiFact({ phase: "F0", reading: ACTIVE, cleanContext: false });
    expect(fact.publication).toEqual({ status: "not_published", reason: "context_not_clean" });
    expect(JSON.stringify(fact)).not.toContain("por defecto");
  });

  it("keeps F1 separate from F0 and publishes no text without an approved F1 wording (A2)", () => {
    const fact = projectPublicAuditV2LiFact({ phase: "F1", reading: ACTIVE, cleanContext: true });
    expect(fact.phase).toBe("F1");
    expect(fact.publication).toEqual({ status: "not_published", reason: "no_approved_text_for_phase" });
    expect(JSON.stringify(fact)).not.toContain("por defecto");
  });

  it("does not publish a fact from the panel-opening phase F3 (A5)", () => {
    const fact = projectPublicAuditV2LiFact({ phase: "F3", reading: ACTIVE, cleanContext: true });
    expect(fact.publication).toEqual({ status: "not_published", reason: "phase_not_publishable" });
  });

  it("publishes nothing when every option is inactive or the reading is not evaluable (A4)", () => {
    expect(projectPublicAuditV2LiFact({ phase: "F0", reading: INACTIVE, cleanContext: true }).publication)
      .toEqual({ status: "not_published", reason: "no_active_option" });
    expect(projectPublicAuditV2LiFact({ phase: "F0", reading: UNREADABLE, cleanContext: true }).publication)
      .toEqual({ status: "not_published", reason: "not_evaluable" });
  });

  it("keeps the structured fact free of provider or purpose names (A7)", () => {
    const fact = projectPublicAuditV2LiFact({ phase: "F0", reading: ACTIVE, cleanContext: true });
    expect(Object.keys(fact).sort()).toEqual(["kind", "phase", "publication", "reading"]);
    expect(JSON.stringify(fact)).not.toMatch(/google|meta|hotjar|matomo|tag manager|publicidad|medici/iu);
  });
});

describe("F0 and F1 from one flow through the reader (A1 + A2)", () => {
  const panelAt = (checked: boolean): PublicAuditV2LiPanelPage => ({
    frames: () => [
      {
        url: () => "https://example.test/",
        evaluate: async <R>(): Promise<R> => [{ label: "Activar", context: "Interés legítimo", checked }] as unknown as R,
      },
    ],
  });

  it("keeps the initial state and the after-reject state as separate facts", async () => {
    const collect = () => [];
    const initial = projectPublicAuditV2LiFact({
      phase: "F0",
      reading: await readPublicAuditV2LiPanel(panelAt(true), collect),
      cleanContext: true,
    });
    const afterReject = projectPublicAuditV2LiFact({
      phase: "F1",
      reading: await readPublicAuditV2LiPanel(panelAt(true), collect),
      cleanContext: true,
    });
    expect(initial.phase).toBe("F0");
    expect(afterReject.phase).toBe("F1");
    expect(initial.publication.status).toBe("publishable");
    expect(afterReject.publication.status).toBe("not_published");
  });
});
