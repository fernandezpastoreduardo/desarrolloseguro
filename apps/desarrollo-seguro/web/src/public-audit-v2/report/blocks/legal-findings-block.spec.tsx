import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
} from "../../legal-texts/approved-legal-texts.js";
import {
  NO_NOTICE_CONDUCT_LABEL,
  NO_NOTICE_ABSENCE_CHECK_PUBLISHED,
  NO_NOTICE_INCONCLUSIVE_LABEL,
  NO_NOTICE_INCONCLUSIVE_TEXT,
  NO_NOTICE_QUALIFIED_NOTE,
  NO_NOTICE_SPECIFIC_DISCLAIMER,
} from "../../copy/no-notice-copy.js";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { LegalFindingsBlock } from "./legal-findings-block.js";
import { selectLegalFindings } from "./legal-findings-presenter.js";

function renderLegal(observedAt?: string | null) {
  const model = selectLegalFindings(legalPresentationReport(observedAt));
  if (model === null) throw new Error("el fixture legal debe producir un modelo");
  return render(<LegalFindingsBlock model={model} />);
}

describe("selectLegalFindings", () => {
  it("no devuelve modelo cuando no hay incumplimientos legales acreditados", () => {
    expect(selectLegalFindings(publicAuditReportV2Fixture("complete"))).toBeNull();
  });

  it("separa la descripción propia del bloque jurídico común", () => {
    const model = selectLegalFindings(legalPresentationReport());
    expect(model?.cards).toHaveLength(1);
    expect(model?.cards[0]?.descriptionParagraphs.join(" ")).not.toMatch(/Calificación legal|no se acumula/u);
    expect(model?.cards[0]?.heading).toBe("Hallazgo jurídico acreditado: cookies de seguimiento antes de elegir");
  });
});

describe("LegalFindingsBlock", () => {
  afterEach(cleanup);

  it("encabeza con el recuento y pone la frase llana encima de cada tarjeta", () => {
    const { container } = renderLegal();
    expect(screen.getByText("1 hallazgo jurídico acreditado")).toBeVisible();
    const item = container.querySelector("ul.ds-fact-list > li")!;
    expect(item.firstElementChild).toHaveTextContent("La web guarda seguimiento antes de que elijas");
    expect(item.lastElementChild?.tagName).toBe("ARTICLE");
  });

  it("pinta la tarjeta siempre visible, fuera de cualquier plegable, con nivel legal acreditado", () => {
    const { container } = renderLegal();
    const region = screen.getByRole("region", { name: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro" });
    expect(region).toHaveAttribute("data-level", "legal-proven");
    expect(container.querySelector("details")).toBeNull();
    expect(within(region).getByRole("article", { name: /cookies de seguimiento antes de elegir/iu })).toBeVisible();
  });

  it("muestra el descargo y las condiciones de medición literales junto a la fecha", () => {
    renderLegal();
    expect(screen.getByText(PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1)).toBeInTheDocument();
    expect(screen.getByText(PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/Fecha de observación:/u).closest("p")).toHaveTextContent("10 dic 2026, 10:00 UTC.");
  });

  it("dice que la fecha no está disponible en lugar de inventarla", () => {
    renderLegal(null);
    expect(screen.getByText("Fecha de observación no disponible.")).toBeInTheDocument();
  });

  it("no contiene anclas ni cifras económicas: la cuantía vive solo en el bloque común", () => {
    const { container } = renderLegal();
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.textContent).not.toContain("€");
    expect(container.textContent).not.toMatch(/Calificación legal|Organismo competente/u);
  });

  it("cita las fuentes con su título visible, sin enlazarlas", () => {
    renderLegal();
    expect(screen.getAllByText(/Fuentes:/u)[0]?.closest("p")).toHaveTextContent("Ley 34/2002 (texto consolidado)");
  });
});

const NO_NOTICE_VARIANT = {
  findingCode: "no_notice_unexempt_cookies_before_choice",
  phase: "before_consent",
  conductCode: "unexempt_cookies_without_visible_consent",
} as const;

describe("hallazgo de ausencia de aviso con cookies no exentas", () => {
  afterEach(cleanup);

  function renderNoNotice() {
    const model = selectLegalFindings(legalPresentationReport(undefined, NO_NOTICE_VARIANT));
    if (model === null) throw new Error("el fixture legal debe producir un modelo");
    return { model, ...render(<LegalFindingsBlock model={model} />) };
  }

  it("pinta el título y los párrafos del hallazgo con el literal prudente, siempre visibles", () => {
    const { model, container } = renderNoNotice();
    expect(model.cards[0]?.heading).toBe(
      "Hallazgo jurídico acreditado: Instalación de cookies no exentas sin mecanismo visible de consentimiento");
    expect(model.cards[0]?.descriptionParagraphs).toHaveLength(3);
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getByText("La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.")).toBeVisible();
    expect(screen.getByText(/artículo 22\.2 de la Ley 34\/2002/u)).toBeVisible();
    expect(container.textContent).not.toMatch(/38\.4|30\.000|multa|infracción/u);
  });

  it("muestra el descargo específico literal y la relación con la regla A", () => {
    renderNoNotice();
    for (const paragraph of NO_NOTICE_SPECIFIC_DISCLAIMER) expect(screen.getByText(paragraph)).toBeVisible();
    expect(screen.getByText(NO_NOTICE_QUALIFIED_NOTE)).toBeVisible();
    expect(screen.getByText(NO_NOTICE_CONDUCT_LABEL, { exact: false })).toBeVisible();
    expect(screen.getByText("Hecho observado:")).toBeVisible();
    expect(screen.queryByText("Conducta:")).toBeNull();
    expect(screen.getByText("Alcance de este resultado")).toBeVisible();
  });

  it("no pinta la nota «No concluyente» cuando la ausencia está acreditada", () => {
    const { model } = renderNoNotice();
    expect(model.absenceNotice).toBeNull();
    expect(screen.queryByText(NO_NOTICE_INCONCLUSIVE_TEXT)).toBeNull();
  });

  it("no añade anclas ni cifras fuera de los textos literales", () => {
    const { container } = renderNoNotice();
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.textContent).not.toContain("€");
  });
});

describe("estado «No concluyente» de la ausencia de aviso (oculto hasta T8)", () => {
  afterEach(cleanup);

  it("con la regla A y sin la ausencia ejecutada no muestra la nota, ni su rótulo ni su texto", () => {
    expect(NO_NOTICE_ABSENCE_CHECK_PUBLISHED).toBe(false);
    const model = selectLegalFindings(legalPresentationReport());
    expect(model?.absenceNotice).toBeNull();
    const { container } = render(<LegalFindingsBlock model={model!} />);
    expect(screen.queryByText(NO_NOTICE_INCONCLUSIVE_TEXT, { exact: false })).toBeNull();
    expect(container.textContent).not.toContain(NO_NOTICE_INCONCLUSIVE_LABEL);
  });

  it("tampoco aparece en otras fases ni sin hallazgos de la regla A", () => {
    const afterReject = selectLegalFindings(legalPresentationReport(undefined, {
      findingCode: "tracking_storage_persists_after_reject", phase: "rejected", conductCode: "tracker_storage_after_reject",
    }));
    expect(afterReject?.absenceNotice).toBeNull();
  });

  it("con el texto del dictamen n.º 19, la nota se distingue y no cuenta como hallazgo acreditado", () => {
    const model = selectLegalFindings(legalPresentationReport())!;
    const withNotice = { ...model, absenceNotice: { label: NO_NOTICE_INCONCLUSIVE_LABEL, text: NO_NOTICE_INCONCLUSIVE_TEXT } };
    const { container } = render(<LegalFindingsBlock model={withNotice} />);
    const note = screen.getByTestId("absence-notice");
    expect(note).toHaveClass("ds-fact__note--inconclusive");
    expect(note).toHaveTextContent(`No concluyente. ${NO_NOTICE_INCONCLUSIVE_TEXT}`);
    expect(container.querySelectorAll("ul.ds-fact-list > li")).toHaveLength(model.cards.length);
    expect(note.closest("li")).toBeNull();
  });
});
