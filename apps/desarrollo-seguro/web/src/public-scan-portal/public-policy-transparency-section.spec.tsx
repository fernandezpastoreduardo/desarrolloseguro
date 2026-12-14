import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicPolicyTransparencyAssessment } from "./public-scan-contract.js";
import {
  getPublicPolicyTransparencySummary,
  PublicPolicyTransparencySection,
} from "./public-policy-transparency-section.js";

const summaries: Array<[PublicPolicyTransparencyAssessment["reasonCode"], string]> = [
  ["disclosure_found", "La información pública del sitio identifica servicios externos y explica para qué se usan."],
  ["policy_link_missing", "No encontramos información pública que explique qué servicios externos usa el sitio. Por eso no se puede saber qué entidades pueden recibir datos."],
  ["policy_content_missing", "El sitio enlaza información sobre sus servicios, pero su contenido no se pudo consultar."],
  ["policy_page_unavailable", "La información pública enlazada no estaba disponible. Así, las personas no pueden revisar qué servicios se usan."],
  ["service_purpose_missing", "La información pública no explica con claridad qué servicios externos se usan ni para qué."],
  ["access_denied", "No fue posible consultar la información pública sobre los servicios externos."],
  ["auditor_error", "La comprobación terminó sin resultado por un error técnico del auditor."],
  ["budget_exhausted", "La comprobación terminó incompleta al alcanzar el límite del auditor."],
];

function assessment(reasonCode: PublicPolicyTransparencyAssessment["reasonCode"]): PublicPolicyTransparencyAssessment {
  return {
    policyVersion: "public-policy-v1",
    status: reasonCode === "disclosure_found" ? "pass" : reasonCode === "auditor_error" || reasonCode === "budget_exhausted" ? "unknown" : "fail",
    reasonCode,
    evidence: {
      linksFound: 0,
      pagesInspected: 0,
      unavailablePages: 0,
      accessDeniedPages: 0,
      providerMentions: 0,
      providersMissingPurpose: 0,
      categories: [],
    },
  };
}

describe("PublicPolicyTransparencySection", () => {
  afterEach(cleanup);

  it.each(summaries)("preserves the exact summary for %s", (reasonCode, expected) => {
    expect(getPublicPolicyTransparencySummary(assessment(reasonCode))).toBe(expected);
  });

  it("renders the accessible heading, summary, and existing explanatory note", () => {
    render(<PublicPolicyTransparencySection assessment={assessment("disclosure_found")} />);

    expect(screen.getByRole("region", { name: "Servicios externos detectados" })).toBeVisible();
    expect(screen.getByText(summaries[0][1])).toBeVisible();
    expect(screen.getByText("Esta parte compara los servicios visibles desde fuera con los que el sitio explica en su información pública. Las declaraciones de cada proveedor se enlazan como fuente.")).toBeVisible();
  });
});
