/** Fábricas de entradas sintéticas para las pruebas de las comprobaciones de accesibilidad. */
import type {
  AccessibleNameSourceV1,
  PublicAuditAccessibilityElementV1,
  PublicAuditAccessibilityPageObservationV1,
} from "./public-audit-v2-accessibility-check-input.js";

export const OBSERVED: PublicAuditAccessibilityPageObservationV1 = { status: "observed" };

export function elementFixture(
  tag: string,
  options: {
    position?: number;
    attributes?: Record<string, string>;
    hidden?: boolean;
    accessibleName?: string | null;
    nameSource?: AccessibleNameSourceV1;
  } = {},
): PublicAuditAccessibilityElementV1 {
  return {
    tag,
    position: options.position ?? 0,
    attributes: options.attributes ?? {},
    hidden: options.hidden ?? false,
    accessibleName: options.accessibleName ?? null,
    nameSource: options.nameSource ?? "none",
  };
}
