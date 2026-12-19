import { describe, expect, it } from "vitest";
import {
  locatePublicAuditV2RejectControl,
  locatePublicAuditV2RejectControls,
  type PublicAuditV2RejectLocatorNode,
} from "./public-audit-v2-consent-reject-locator.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

const VIEWPORT = { width: 1280, height: 800 };
const VISIBLE: PublicAuditV2RejectControlMeasure = {
  box: { x: 10, y: 10, width: 120, height: 40 },
  opacity: 1,
  visibility: "visible",
  centerCovered: false,
};
const HIDDEN: PublicAuditV2RejectControlMeasure = { ...VISIBLE, opacity: 0 };

describe("locatePublicAuditV2RejectControls: un control por mecanismo", () => {
  it("dos mecanismos con un rechazo visible cada uno producen dos controles en orden DOM", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar todo", mechanismKey: "cmp-a" },
      { role: "text", text: "Aviso" },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b" },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({
      status: "found",
      controls: [
        { nodeIndex: 0, role: "button" },
        { nodeIndex: 2, role: "button" },
      ],
    });
  });

  it("el resultado con varios mecanismos está congelado", () => {
    const result = locatePublicAuditV2RejectControls(
      [
        { role: "button", text: "Rechazar", mechanismKey: "a" },
        { role: "link", text: "Reject", mechanismKey: "b" },
      ],
      VIEWPORT,
    );
    expect(result.status).toBe("found");
    if (result.status === "found") expect(Object.isFrozen(result.controls)).toBe(true);
  });

  it("un mecanismo con dos capas visibles de nombres distintos es ambiguo", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar", mechanismKey: "cmp-a", measure: VISIBLE },
      { role: "button", text: "Solo necesarias", mechanismKey: "cmp-a", measure: VISIBLE },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b", measure: VISIBLE },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({ status: "ambiguous" });
  });

  it("un mecanismo con dos candidatos equivalentes visibles es ambiguo aunque el otro mecanismo sea claro", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar todo", mechanismKey: "cmp-a" },
      { role: "link", text: "Rechazar todo", mechanismKey: "cmp-a" },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b" },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({ status: "ambiguous" });
  });

  it("un mecanismo con dos capas del mismo botón cuenta como un control si la capa oculta no es visible", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar todo", mechanismKey: "cmp-a", measure: HIDDEN },
      { role: "button", text: "Rechazar todo", mechanismKey: "cmp-a", measure: VISIBLE },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b", measure: VISIBLE },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({
      status: "found",
      controls: [
        { nodeIndex: 1, role: "button" },
        { nodeIndex: 2, role: "button" },
      ],
    });
  });

  it("un mecanismo cuyo único rechazo no es visible no aporta control", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar", mechanismKey: "cmp-a", measure: HIDDEN },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b", measure: VISIBLE },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({
      status: "found",
      controls: [{ nodeIndex: 1, role: "button" }],
    });
  });

  it("ningún mecanismo con rechazo visible produce not_found", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar", mechanismKey: "cmp-a", measure: HIDDEN },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b", measure: { ...VISIBLE, box: { x: 0, y: 0, width: 23, height: 23 } } },
    ];
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual({ status: "not_found" });
  });
});

describe("locatePublicAuditV2RejectControls: casos límite de visibilidad", () => {
  it.each<[string, PublicAuditV2RejectControlMeasure, boolean]>([
    ["23×23 no cuenta", { ...VISIBLE, box: { x: 10, y: 10, width: 23, height: 23 } }, false],
    ["24×24 cuenta", { ...VISIBLE, box: { x: 10, y: 10, width: 24, height: 24 } }, true],
    ["opacidad 0 no cuenta", { ...VISIBLE, opacity: 0 }, false],
    ["tapado en el centro no cuenta", { ...VISIBLE, centerCovered: true }, false],
    ["fuera del viewport no cuenta", { ...VISIBLE, box: { x: 2000, y: 10, width: 120, height: 40 } }, false],
    ["visibility hidden no cuenta", { ...VISIBLE, visibility: "hidden" }, false],
  ])("%s", (_name, measure, expectedVisible) => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [{ role: "button", text: "Rechazar", measure }];
    const expected = expectedVisible ? { status: "found", controls: [{ nodeIndex: 0, role: "button" }] } : { status: "not_found" };
    expect(locatePublicAuditV2RejectControls(nodes, VIEWPORT)).toEqual(expected);
  });

  it("con medición y sin viewport no hay control visible (fail-closed)", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [{ role: "button", text: "Rechazar", measure: VISIBLE }];
    expect(locatePublicAuditV2RejectControls(nodes)).toEqual({ status: "not_found" });
  });

  it("sin medición el nodo se trata como antes (sin filtro de visibilidad)", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [{ role: "button", text: "Rechazar" }];
    expect(locatePublicAuditV2RejectControls(nodes)).toEqual({ status: "found", controls: [{ nodeIndex: 0, role: "button" }] });
  });
});

describe("locatePublicAuditV2RejectControl (contrato de un solo mecanismo, sin cambios)", () => {
  it("con dos mecanismos devuelve ambiguous, como antes, porque el paso aún no gestiona listas", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar", mechanismKey: "cmp-a" },
      { role: "button", text: "Reject all", mechanismKey: "cmp-b" },
    ];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "ambiguous" });
  });

  it("con un único mecanismo y un único candidato devuelve found", () => {
    const nodes: PublicAuditV2RejectLocatorNode[] = [
      { role: "button", text: "Rechazar", mechanismKey: "cmp-a", measure: VISIBLE },
      { role: "button", text: "Aceptar todo", mechanismKey: "cmp-a", measure: VISIBLE },
    ];
    expect(locatePublicAuditV2RejectControl(nodes, VIEWPORT)).toEqual({ status: "found", nodeIndex: 0, role: "button" });
  });
});
