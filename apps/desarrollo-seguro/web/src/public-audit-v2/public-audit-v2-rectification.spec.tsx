import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicAuditV2ReadApi } from "./public-audit-v2-api.js";
import { PublicAuditV2Page } from "./public-audit-v2-page.js";
import { publicAuditReportV2Fixture } from "./report/public-audit-report-test-fixture.js";

const REVIEWED_AT = "2026-12-24T10:00:00.000Z";
const NOTICE = "Informe marcado como rectificado";
// Literales del dictamen 33.
const COMMON = "Tras una revisión realizada el 24 dic 2026 a las 10:00 UTC, este informe ha sido marcado como rectificado. "
  + "El informe original se conserva tal como se publicó, sin cambios. ";
const affects = (element: string) =>
  `${COMMON}La rectificación afecta ${element}. El resultado original puede contener un error en ese aspecto.`;
const UNDETERMINED = `${COMMON}La revisión afecta a uno o más elementos del análisis que requieren comprobación adicional. `
  + "El resultado original puede contener un error.";
// Título publicado del hallazgo (sin comillas); la composición añade las comillas curvas del dictamen 37, punto 7.
const TITLE = "Actividad analítica antes de la elección";
const mark = (element: unknown, siteChange: unknown = false) => ({ reviewedAt: REVIEWED_AT, element, siteChange });
// Literal del dictamen 34, C2.
const SITE_CHANGE = "El sitio fue observado posteriormente con un comportamiento diferente.";
const paragraphs = (note: HTMLElement) => [...note.querySelectorAll("p")].map((paragraph) => paragraph.textContent);

function clientFor(body: unknown) {
  return createPublicAuditV2ReadApi(vi.fn(async () => Response.json(body)));
}

async function openReport(body: ReturnType<typeof publicAuditReportV2Fixture> & { rectifications?: unknown }) {
  window.history.replaceState({}, "", `/app/v2/?audit-report=${body.reportId}&audit-host=${body.hostname}`);
  render(<PublicAuditV2Page api={clientFor(body)} />);
  // La vista de carga tiene su propio `h1`: se espera al informe ya pintado.
  const main = await screen.findByRole("main", { name: "Informe público de auditoría" }, { timeout: 10_000 });
  return within(main).getByRole("heading", { level: 1 });
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("public audit V2 rectification notice", () => {
  it("shows no notice for a report without a mark", async () => {
    await openReport(publicAuditReportV2Fixture());
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it.each<[string, unknown, string]>([
    ["a finding", { kind: "finding", findingCode: "analytics_before_choice" }, affects(`al hallazgo “${TITLE}”`)],
    ["the classification of a finding", { kind: "finding_classification", findingCode: "analytics_before_choice" },
      affects(`a la clasificación del hallazgo “${TITLE}”`)],
    ["the score", { kind: "score" }, affects("a la nota")],
    ["an undetermined element", null, UNDETERMINED],
  ])("shows the approved literal for %s before the verdict", async (_case, element, literal) => {
    const heading = await openReport({ ...publicAuditReportV2Fixture(), rectifications: [mark(element)] });
    const notice = screen.getByRole("note");

    expect(within(notice).getByText(NOTICE)).toBeInTheDocument();
    expect([...notice.querySelectorAll("p")].slice(1).map((paragraph) => paragraph.textContent)).toEqual([literal]);
    expect(notice.querySelector("time")).toHaveAttribute("datetime", REVIEWED_AT);
    expect(notice.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("publishes a later change of the site apart from any rectification", async () => {
    await openReport({ ...publicAuditReportV2Fixture(), rectifications: [mark(null, true)] });
    const notice = screen.getByRole("note");

    expect(paragraphs(notice)).toEqual([SITE_CHANGE]);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it("keeps the rectification and the later change of the site in separate notes", async () => {
    await openReport({ ...publicAuditReportV2Fixture(), rectifications: [mark({ kind: "score" }), mark(null, true)] });
    const [rectified, observed] = screen.getAllByRole("note");

    expect(paragraphs(rectified!)).toEqual([NOTICE, affects("a la nota")]);
    expect(paragraphs(observed!)).toEqual([SITE_CHANGE]);
  });

  it("shows the whole history under one heading", async () => {
    await openReport({ ...publicAuditReportV2Fixture(), rectifications: [mark({ kind: "score" }), mark(null)] });
    const notice = screen.getByRole("note");

    expect(within(notice).getAllByText(NOTICE)).toHaveLength(1);
    expect([...notice.querySelectorAll("p")].slice(1).map((paragraph) => paragraph.textContent))
      .toEqual([affects("a la nota"), UNDETERMINED]);
  });

  it.each<[string, unknown]>([
    ["a null history", null],
    ["an empty history", []],
    ["a non canonical date", [{ reviewedAt: "2026-12-24", element: null, siteChange: false }]],
    ["an unknown key", [{ reviewedAt: REVIEWED_AT, element: null, siteChange: false, reason: "wording_error" }]],
    ["an element kind outside the list", [mark({ kind: "other" })]],
    ["a site change that is not a boolean", [mark(null, "yes")]],
    ["a site change that names an element", [mark({ kind: "score" }, true)]],
    ["free text in the element", [mark({ kind: "score", text: "texto libre" })]],
    ["a finding that is not in the report", [mark({ kind: "finding", findingCode: "tls_certificate_expired" })]],
  ])("rejects a response with %s", async (_case, rectifications) => {
    const report = publicAuditReportV2Fixture();
    await expect(clientFor({ ...report, rectifications }).loadReport(report.reportId))
      .rejects.toMatchObject({ code: "invalid_response" });
  });
});
