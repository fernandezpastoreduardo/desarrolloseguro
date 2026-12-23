import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import {
  PUBLIC_AUDIT_DIMENSION_TABLE_V1,
  assertDimensionTableCoversCausalRulesV3,
  dimensionAssignmentOfCausalRuleV3,
} from "./public-audit-dimension-table-v3.js";

describe("tabla grupo → dimensión V3", () => {
  it("tiene una entrada por cada regla causal del catálogo, sin huecos ni sobrantes", () => {
    expect(() => assertDimensionTableCoversCausalRulesV3()).not.toThrow();
    expect(Object.keys(PUBLIC_AUDIT_DIMENSION_TABLE_V1).sort())
      .toEqual([...PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1].sort());
  });

  it("detecta una regla del catálogo que falta en la tabla", () => {
    expect(() => assertDimensionTableCoversCausalRulesV3([...PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1, "regla_nueva_v1"]))
      .toThrow("public_audit_dimension_table_mismatch");
  });

  it("asigna almacenamiento a cumplimiento legal e identificadores y peticiones a privacidad", () => {
    expect(dimensionAssignmentOfCausalRuleV3("tracker_storage_before_choice_v1")).toBe("legal");
    expect(dimensionAssignmentOfCausalRuleV3("tracker_storage_after_reject_v1")).toBe("legal");
    expect(dimensionAssignmentOfCausalRuleV3("tracker_identifier_before_choice_v1")).toBe("privacy");
    expect(dimensionAssignmentOfCausalRuleV3("tracker_identifier_after_reject_v1")).toBe("privacy");
    expect(dimensionAssignmentOfCausalRuleV3("tracker_identifier_accredited_after_reject_v1")).toBe("privacy");
    expect(dimensionAssignmentOfCausalRuleV3("tracker_request_after_reject_v1")).toBe("privacy");
  });

  it("deja los candidatos sin penalización y los hallazgos técnicos fuera de las dimensiones iniciales", () => {
    expect(dimensionAssignmentOfCausalRuleV3("tracker_identifier_candidate_before_choice_v1")).toBe("candidate");
    for (const rule of [
      "tls_certificate_failure_v1", "security_header_absent_v1", "cookie_flag_absent_v1", "http_server_error_v1",
      "dns_no_public_address_v1", "requested_url_unavailable_404_v1",
    ]) {
      expect(dimensionAssignmentOfCausalRuleV3(rule)).toBe("outside_initial");
    }
  });

  it("rechaza una regla sin entrada en la tabla, sin valor por defecto", () => {
    expect(() => dimensionAssignmentOfCausalRuleV3("regla_inexistente_v1")).toThrow("public_audit_dimension_table_unknown_rule");
    expect(() => dimensionAssignmentOfCausalRuleV3("constructor")).toThrow("public_audit_dimension_table_unknown_rule");
  });
});
