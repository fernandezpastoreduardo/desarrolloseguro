import {
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1,
  type PublicAuditTransparencyDeclarationV1,
  type PublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencySignalCodeV1,
  type PublicAuditTransparencySignalV1,
} from "@desarrolloseguro/core/public-audit-transparency-v1";

type Overrides = Partial<Record<PublicAuditTransparencySignalCodeV1, PublicAuditTransparencySignalV1>>;

function measurement(
  overrides: Overrides,
  declaration: PublicAuditTransparencyDeclarationV1 | null,
  fallback: "not_detected" | "not_measured" = "not_detected",
): PublicAuditTransparencyMeasurementV1 {
  return {
    measurementVersion: "public-audit-transparency-v1",
    observedAt: "2026-12-25T10:44:12.000Z",
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => overrides[code] ??
      // TR-B5 y TR-B6 aún no los expone el motor.
      { code, state: code === "TR-B5" || code === "TR-B6" ? "not_measured" : fallback }),
    declaration,
  };
}

const EVERY_CATEGORY: PublicAuditTransparencyDeclarationV1 = {
  partnerCounts: { panel: 812, tcfString: 790 },
  listStatus: "read",
  list: { total: 812, withoutInformation: 3, incomplete: true, categories: [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 99].map((id) => ({ group: "data" as const, id, partners: 2 })),
    ...[1, 2, 3].map((id) => ({ group: "feature" as const, id, partners: 1 })),
    ...[1, 2].map((id) => ({ group: "special_feature" as const, id, partners: 1 })),
  ] },
};

const DECLARED_DATA: NonNullable<PublicAuditTransparencyMeasurementV1["declaredData"]> = {
  sourcesRead: ["notice", "panel", "linked_text"],
  items: [
    { code: "ip_address", sources: ["notice", "linked_text"],
      quote: { source: "notice", text: "Nosotros y nuestros socios tratamos datos personales como las direcciones IP." } },
    { code: "browsing_data", sources: ["panel"], quote: null },
  ],
};

const unmeasured = (code: PublicAuditTransparencySignalCodeV1) => ({ code, state: "not_measured" as const });

export const TRANSPARENCY_CASES = {
  full: () => ({ ...measurement({
    "TR-A3": { code: "TR-A3", state: "detected" },
    "TR-B1": { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: 3, rejectOnFirstLayer: false } },
    "TR-B2": { code: "TR-B2", state: "detected", count: 4 },
    "TR-C1": { code: "TR-C1", state: "detected", count: 812 },
    "TR-C2": { code: "TR-C2", state: "detected", count: 1 },
    "TR-D1": unmeasured("TR-D1"), "TR-D2": unmeasured("TR-D2"),
  }, EVERY_CATEGORY), declaredData: DECLARED_DATA }),
  clean: () => measurement({}, { partnerCounts: { panel: 3, tcfString: null }, listStatus: "not_presented", list: null }),
  none: () => measurement({}, null, "not_measured"),
};
