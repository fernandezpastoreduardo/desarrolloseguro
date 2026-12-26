import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../../public-audit-report-test-fixture.js";
import type { PublicAuditReport } from "../../report-block.js";
import { VerdictBlock } from "../verdict-block.js";
import { selectVerdict } from "../verdict-presenter.js";
import type { DeclaredData, DeclaredDataCode } from "./declared-data-contract.js";
import { DeclaredDataBlock } from "./declared-data-block.js";
import { selectDeclaredData } from "./declared-data-presenter.js";

// Datos sintéticos: el motor aún no publica `declaredData`.
const declared = (codes: DeclaredDataCode[], changes: Partial<DeclaredData> = {}): DeclaredData => ({
  status: "declared", reason: null, sourcesRead: ["notice"], sourcesNotRead: [],
  items: codes.map((code) => ({ code, recipients: ["partners"], sources: ["notice"] })),
  ...changes,
});
const report = (declaredData?: DeclaredData): PublicAuditReport => ({
  ...publicAuditReportV2Fixture("complete"),
  transparencyMeasurement: { measurementVersion: "public-audit-transparency-v1", observedAt: "2026-12-26T10:00:00.000Z",
    signals: [], declaration: null, ...(declaredData === undefined ? {} : { declaredData }) },
}) as unknown as PublicAuditReport;
const SIX: DeclaredDataCode[] = ["personal_data", "email", "ip_address", "browsing_data", "device_identifiers", "precise_location"];

describe("datos que la web declara recoger", () => {
  afterEach(cleanup);

  it("sin dato, con otro estado o con otra forma no hay nada que pintar", () => {
    expect(selectDeclaredData(report())).toBeNull();
    for (const status of ["none_recognized", "unreadable", "not_applicable"] as const) {
      expect(selectDeclaredData(report(declared([], { status })))).toBeNull();
    }
    expect(selectDeclaredData(report({ status: "declared" } as unknown as DeclaredData))).toBeNull();
    expect(selectVerdict(report()).declaredData).toBeNull();
  });

  it("ordena ubicación, navegación e identificadores primero y deja el resto en «Ver todo»", () => {
    expect(selectDeclaredData(report(declared(SIX)))).toEqual({
      short: ["Tu ubicación precisa", "Tu navegación por la web (lo que visitas)", "Tu dirección IP", "Un código que identifica tu dispositivo"],
      rest: ["Tu correo electrónico", "Datos personales (sin detallar cuáles)"],
      total: 6,
      incomplete: null,
    });
  });

  it("dice que puede faltar algo solo si no se leyó una fuente por tiempo o error", () => {
    const note = (reason: "time_limit" | "read_error" | "not_offered") =>
      selectDeclaredData(report(declared(["email"], { sourcesNotRead: [{ source: "panel", reason }] })))!.incomplete;
    expect(note("time_limit")).toMatch(/^Puede faltar algo/u);
    expect(note("read_error")).toMatch(/^Puede faltar algo/u);
    expect(note("not_offered")).toBeNull();
  });

  it("es de Transparencia, sin lenguaje de incumplimiento ni consejos", () => {
    render(<DeclaredDataBlock model={selectDeclaredData(report(declared(SIX)))!} />);
    const region = screen.getByRole("region", { name: "Si aceptas, esta web declara que puede recoger:" });
    expect(region).toHaveTextContent("Transparencia");
    expect(screen.getByText("Ver todo (6)")).toBeInTheDocument();
    expect(region.textContent).not.toMatch(/jurídic|incumpl|infracci|AEPD|artículo|Qué hacer/iu);
  });

  it("tiene hueco propio en el resumen, tras los hallazgos jurídicos y antes de «Lo que debes saber»", () => {
    const model = selectVerdict(report(declared(["email"])));
    const { container } = render(<VerdictBlock model={model} lead={<p key="lead">jurídicos</p>} />);
    const order = [...container.querySelectorAll(".ds-verdict__lead, .ds-declared-data, .ds-key-points")]
      .map(({ classList }) => classList[0]);
    expect(order).toEqual(["ds-verdict__lead", "ds-declared-data", "ds-key-points"].filter((name) => order.includes(name)));
    expect(order.slice(0, 2)).toEqual(["ds-verdict__lead", "ds-declared-data"]);
  });
});
