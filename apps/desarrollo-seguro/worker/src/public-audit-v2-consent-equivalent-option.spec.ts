import { describe, expect, it } from "vitest";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import { explainedExclusionsOf } from "./public-audit-v2-consent-equivalent-option.js";

const observation = (afterReject: unknown) => ({
  status: "observed", failureCode: null, requestedHostname: "example.net", observedAt: "2026-12-25T10:00:00.000Z",
  pageLoad: "complete", pendingRequestCount: 0, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
  afterReject,
});
const option = {
  kind: "technical_only", buttonLabel: "Solo técnicas", layer: "first", exclusionsExplained: "no", nonNecessaryExcluded: false, cmpScope: null, explanationText: null,
  outcome: {
    status: "applied", observedAt: "2026-12-25T10:00:01.000Z", cookies: [], webStorage: [], thirdPartyRequests: [],
    pageLoad: "complete", pendingRequestCount: 0,
  },
};
const issues = (afterReject: unknown) => observationIssues(observation(afterReject), { afterRejectRequested: true });

describe("opción equivalente en el transporte", () => {
  it("se admite junto a control_not_found y control_ambiguous", () => {
    for (const status of ["control_not_found", "control_ambiguous"]) {
      expect(issues({ status, equivalentOption: option })).toEqual([]);
    }
    expect(issues({ status: "control_not_found", equivalentOption: { ...option, outcome: { status: "click_uncertain" } } })).toEqual([]);
  });

  it.each([
    ["en otro estado", { status: "capture_failed", equivalentOption: option }],
    ["con un texto sin acotar", { status: "control_not_found", equivalentOption: { ...option, buttonLabel: "x".repeat(129) } }],
    ["con un campo de más", { status: "control_not_found", equivalentOption: { ...option, url: "https://example.net" } }],
  ])("se rechaza %s", (_, afterReject) => {
    expect(issues(afterReject)).not.toEqual([]);
  });
});

describe("el aviso explica qué excluye la opción", () => {
  it("no: no habla de seguimiento ni publicidad", () => {
    expect(explainedExclusionsOf("Usamos cookies.")).toEqual({ exclusionsExplained: "no", explanationText: null });
  });

  it("no determinado: habla de publicidad sin decir que quede excluida, o no se pudo leer", () => {
    expect(explainedExclusionsOf("Usamos cookies de publicidad.").exclusionsExplained).toBe("undetermined");
    expect(explainedExclusionsOf("La opción no excluye la publicidad.").exclusionsExplained).toBe("undetermined");
    expect(explainedExclusionsOf(null).exclusionsExplained).toBe("undetermined");
  });
});
