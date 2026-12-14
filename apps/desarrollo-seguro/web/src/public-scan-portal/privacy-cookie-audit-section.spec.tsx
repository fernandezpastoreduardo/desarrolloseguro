import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type PrivacyCookieAudit, type PrivacyCookieSnapshot } from "@desarrolloseguro/core/privacy-score";
import { PrivacyCookieAuditSection } from "./privacy-cookie-audit-section.js";

const completeSnapshot = (cookieNames: string[], matchedCookieCount: number): PrivacyCookieSnapshot => ({
  capturedAtMs: 250,
  complete: true,
  cookieCount: cookieNames.length,
  matchedCookieCount,
  cookies: cookieNames.map((name) => ({
    name,
    domain: "example.net",
    secure: true,
    httpOnly: true,
    ruleIds: name === "_ga" ? ["google-analytics-ga-v1"] : [],
  })),
});

const audit: PrivacyCookieAudit = {
  catalog: [{
    ruleId: "google-analytics-ga-v1",
    datasetVersion: "2026-11",
    category: "analytics",
    provider: "Google Analytics",
    purpose: "Medición de visitas",
    confidence: "high",
    classification: "confirmed",
    sourceUrl: "https://policies.google.com/privacy",
    reviewedAt: "2026-11-01",
  }],
  initial: completeSnapshot(["_ga", "session_marker"], 1),
  reject: {
    status: "evaluated",
    beforeChoice: completeSnapshot([], 0),
    afterChoice: completeSnapshot(["session_marker"], 0),
    afterReload: null,
  },
  accept: {
    status: "evaluated",
    beforeChoice: completeSnapshot([], 0),
    afterChoice: completeSnapshot(["_ga"], 1),
    afterReload: completeSnapshot(["_ga"], 1),
  },
};

function getFlow(heading: string) {
  const section = screen.getByRole("heading", { name: heading }).closest(".ds-portal__cookie-flow");
  if (!(section instanceof HTMLElement)) throw new Error(`Cookie flow not found: ${heading}`);
  return within(section);
}

describe("PrivacyCookieAuditSection", () => {
  afterEach(cleanup);

  it("shows the first visit, rejection and acceptance inventories separately", () => {
    render(<PrivacyCookieAuditSection audit={audit} />);

    const initial = getFlow("Primera visita");
    expect(initial.getByText("2 cookies observadas; 1 coincidencias de catálogo")).toBeVisible();
    expect(initial.getByText("_ga")).toBeVisible();
    expect(initial.getByText("session_marker")).toBeVisible();
    expect(initial.getByText(/Google Analytics · Analítica · Medición de visitas/u)).toBeVisible();
    expect(initial.getByRole("link", { name: "Fuente oficial" })).toHaveAttribute("href", "https://policies.google.com/privacy");
    expect(initial.getByText("Sin coincidencia en el catálogo consultado; finalidad no clasificada.")).toBeVisible();

    const rejection = getFlow("Rechazo · perfil limpio");
    expect(rejection.getByText("0 cookies observadas; 0 coincidencias de catálogo")).toBeVisible();
    expect(rejection.getByText("1 cookie observadas; 0 coincidencias de catálogo")).toBeVisible();
    expect(rejection.getByText("Sin resultado: el auditor no capturó esta etapa.")).toBeVisible();

    const acceptance = getFlow("Aceptación · perfil limpio");
    expect(acceptance.getAllByText("1 cookie observadas; 1 coincidencias de catálogo")).toHaveLength(2);
    expect(acceptance.getAllByText("_ga")).toHaveLength(2);
  });

  it("distinguishes an incomplete inventory from a complete, truncated listing", () => {
    const incompleteAudit: PrivacyCookieAudit = {
      ...audit,
      initial: null,
      reject: {
        ...audit.reject,
        afterChoice: {
          capturedAtMs: null,
          complete: false,
          cookieCount: null,
          matchedCookieCount: 0,
          cookies: [],
        },
      },
      accept: {
        ...audit.accept,
        afterReload: {
          capturedAtMs: 900,
          complete: true,
          cookieCount: 4,
          matchedCookieCount: 1,
          cookies: [{
            name: "_ga",
            domain: "example.net",
            secure: true,
            httpOnly: true,
            ruleIds: ["google-analytics-ga-v1"],
          }],
        },
      },
    };
    render(<PrivacyCookieAuditSection audit={incompleteAudit} />);

    expect(screen.getAllByText("Sin resultado: el auditor no capturó esta etapa.")).toHaveLength(2);
    expect(screen.getByText("Inventario incompleto; el recuento total no está disponible.")).toBeVisible();
    expect(screen.getByText("4 cookies observadas; 1 coincidencias de catálogo (se muestran 1 de 4)")).toBeVisible();
  });

  it("distinguishes an unexecuted consent action from a flow the auditor could not complete", () => {
    const auditWithMissingFlows: PrivacyCookieAudit = {
      ...audit,
      reject: { status: "unknown", beforeChoice: completeSnapshot([], 0), afterChoice: null, afterReload: null },
      accept: { status: "not_applicable", beforeChoice: completeSnapshot([], 0), afterChoice: null, afterReload: null },
    };
    render(<PrivacyCookieAuditSection audit={auditWithMissingFlows} />);

    const rejection = getFlow("Rechazo · perfil limpio");
    expect(rejection.getAllByText("Sin resultado: el auditor no pudo completar este flujo; no hay datos para saber qué ocurrió después.")).toHaveLength(2);
    const acceptance = getFlow("Aceptación · perfil limpio");
    expect(acceptance.getAllByText("No aplica: no se detectó una opción de consentimiento para realizar esta acción.")).toHaveLength(2);
  });

  it("shows an informational notice acknowledgement as its own phase, separate from consent", () => {
    const noticeAudit: PrivacyCookieAudit = {
      ...audit,
      initial: completeSnapshot([], 0),
      informationNoticeAcknowledgement: {
        status: "evaluated",
        beforeChoice: completeSnapshot([], 0),
        afterChoice: completeSnapshot(["_ga"], 1),
        afterReload: completeSnapshot(["_ga"], 1),
      },
    };
    render(<PrivacyCookieAuditSection audit={noticeAudit} />);

    const notice = getFlow("Aviso informativo · perfil limpio");
    expect(notice.getByRole("heading", { name: "Antes de pulsar «Entendido»" })).toBeVisible();
    expect(notice.getByRole("heading", { name: "Después de pulsar «Entendido»" })).toBeVisible();
    expect(notice.getByRole("heading", { name: "Después de recargar" })).toBeVisible();
    expect(notice.getAllByText("1 cookie observadas; 1 coincidencias de catálogo")).toHaveLength(2);
    expect(screen.getByText(/«Entendido» cierra el aviso; no registra una decisión de consentimiento/u)).toBeVisible();
  });
});
