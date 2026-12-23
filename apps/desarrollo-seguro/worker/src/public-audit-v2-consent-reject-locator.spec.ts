import { describe, expect, it } from "vitest";
import {
  locatePublicAuditV2RejectControl,
  normalizePublicAuditV2ControlName,
} from "./public-audit-v2-consent-reject-locator.js";

type Node = { role: string; text: string };

describe("locatePublicAuditV2RejectControl", () => {
  it.each<{ name: string; nodes: Node[]; expected: unknown }>([
    {
      name: "rechazo parcial «Rechazar no esenciales» (texto del vocabulario cerrado)",
      nodes: [{ role: "button", text: "Gestionar preferencias" }, { role: "button", text: "Rechazar no esenciales" }],
      expected: { status: "found", nodeIndex: 1, role: "button" },
    },
    {
      name: "un único candidato de rechazo",
      nodes: [{ role: "text", text: "Aviso" }, { role: "button", text: "Rechazar" }],
      expected: { status: "found", nodeIndex: 1, role: "button" },
    },
    {
      name: "un único candidato con rol link",
      nodes: [{ role: "link", text: "Reject all" }],
      expected: { status: "found", nodeIndex: 0, role: "link" },
    },
    {
      name: "ningún candidato",
      nodes: [{ role: "button", text: "Aceptar todo" }, { role: "button", text: "Configurar" }],
      expected: { status: "not_found" },
    },
    {
      name: "varios candidatos con nombres distintos",
      nodes: [{ role: "button", text: "Rechazar" }, { role: "button", text: "Solo necesarias" }],
      expected: { status: "ambiguous" },
    },
    {
      name: "el mismo nombre repetido cuenta como ambiguo",
      nodes: [{ role: "button", text: "Rechazar todo" }, { role: "link", text: "Rechazar todo" }],
      expected: { status: "ambiguous" },
    },
    {
      name: "nombre parcial no cuenta",
      nodes: [{ role: "button", text: "Rechazar y configurar" }, { role: "button", text: "Rechazar cookies de terceros" }],
      expected: { status: "not_found" },
    },
    {
      name: "rol no permitido no cuenta",
      nodes: [{ role: "heading", text: "Rechazar" }, { role: "checkbox", text: "Rechazar" }, { role: "text", text: "Reject" }],
      expected: { status: "not_found" },
    },
    {
      name: "rol no permitido no genera ambigüedad con un candidato válido",
      nodes: [{ role: "heading", text: "Rechazar" }, { role: "button", text: "Rechazar" }],
      expected: { status: "found", nodeIndex: 1, role: "button" },
    },
    {
      name: "mayúsculas, acentos, espacios y puntuación final",
      nodes: [{ role: "button", text: "  SÓLO   Necesarias. " }],
      expected: { status: "found", nodeIndex: 0, role: "button" },
    },
    {
      name: "mayúsculas y puntuación final en nombre de dos palabras",
      nodes: [{ role: "button", text: "Rechazar Cookies Opcionales!" }],
      expected: { status: "found", nodeIndex: 0, role: "button" },
    },
    {
      name: "lista de nodos vacía",
      nodes: [],
      expected: { status: "not_found" },
    },
  ])("$name", ({ nodes, expected }) => {
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual(expected);
  });

  it("devuelve la posición del nodo en el array de entrada sin exponer el texto", () => {
    const result = locatePublicAuditV2RejectControl([
      { role: "text", text: "Política de cookies" },
      { role: "button", text: "Continuar sin aceptar" },
    ]);
    expect(result).toEqual({ status: "found", nodeIndex: 1, role: "button" });
    expect(JSON.stringify(result)).not.toContain("Continuar");
  });
});

describe("normalizePublicAuditV2ControlName", () => {
  it.each([
    ["Rechazar todas", "rechazar todas"],
    ["Sólo   Necesarias.", "solo necesarias"],
    ["  Reject All!  ", "reject all"],
    ["Configurar", "configurar"],
  ])("normaliza %j a %j", (input, expected) => {
    expect(normalizePublicAuditV2ControlName(input)).toBe(expected);
  });
});
