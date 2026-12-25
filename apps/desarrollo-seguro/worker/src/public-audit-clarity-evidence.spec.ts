import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createClarityEvidenceSealer, openClarityEvidence } from "./public-audit-clarity-evidence-seal.js";
import { openVisualEvidence } from "./public-audit-visual-evidence-seal.js";
import { buildClarityEvidenceRecord } from "./public-audit-v2-clarity-evidence.js";

const USER = "usuario-ficticio-4471";
const SESSION = "sesion-ficticia-9920";
const CONTENT = "contenido-de-pagina-que-no-se-guarda";
const BODY = Buffer.from(JSON.stringify({
  e: ["0.7.0", 1, 0, 10, "proj", USER, SESSION, 1, 0, 0, 0, "https://example.org/area?correo=alguien%40example.org#x"],
  a: [[1, 1, 0, ["Agente de prueba"], 3, ["Título de prueba"]]],
  p: [[2, 5, 1, "DIV", CONTENT]],
}));
const short = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 16);
const record = () => buildClarityEvidenceRecord({
  url: "https://k.clarity.ms/collect?token=secreto", body: BODY,
  requestedAt: "2026-12-25T10:00:00.000Z", elapsedMs: 800,
});

describe("evidencia del intento de envío a Clarity (dictamen 49 §4)", () => {
  it("registra los datos del dictamen sin el cuerpo, sin consultas y con los identificadores como hash", () => {
    expect(record()).toEqual({
      url: "https://k.clarity.ms/collect", method: "POST", requestedAt: "2026-12-25T10:00:00.000Z", elapsedMs: 800,
      bodySha256: createHash("sha256").update(BODY).digest("hex"), bodyBytes: BODY.length,
      fieldNames: ["a", "dimension.PageTitle", "dimension.UserAgent", "e", "e.duration", "e.end", "e.pageNum", "e.platform",
        "e.projectId", "e.sequence", "e.sessionId", "e.start", "e.upload", "e.url", "e.userId", "e.version", "p"],
      ids: { user: short(USER), session: short(SESSION) },
      sample: { pageUrl: "https://example.org/area", title: "Título de prueba", userAgent: "Agente de prueba",
        eventTypes: [1, 5] },
      clarityVersion: "0.7.0",
    });
    const text = JSON.stringify(record());
    for (const secret of [USER, SESSION, CONTENT, "correo", "secreto"]) expect(text).not.toContain(secret);
  });

  it("de un cuerpo ilegible conserva destino, momento y hash", () => {
    expect(buildClarityEvidenceRecord({ url: "https://k.clarity.ms/collect", body: Buffer.from("x"),
      requestedAt: "2026-12-25T10:00:00.000Z", elapsedMs: 1 }))
      .toMatchObject({ bodyBytes: 1, fieldNames: [], ids: { user: null, session: null }, sample: null, clarityVersion: null });
  });

  it("cifra con una subclave propia: la clave visual no abre el texto directamente y la fila queda atada", () => {
    const key = randomBytes(32);
    const [sealed] = createClarityEvidenceSealer(key)({ runId: "run-1", result: "failed" }, [{
      load: 1, sequence: 1,
      detail: { ...record(), noticeFirstVisibleMs: null, noticeRelation: "before_notice_visible",
        browserVersion: "1", trustedInputEvents: 0 },
    }]);
    expect(sealed).toMatchObject({ load: 1, sequence: 1, result: "failed", observedAt: "2026-12-25T10:00:00.000Z" });
    expect(openClarityEvidence(key, "run-1", sealed!)).toMatchObject({ url: "https://k.clarity.ms/collect",
      trustedInputEvents: 0, noticeRelation: "before_notice_visible", analysisVersion: "public-audit-clarity-evidence-v1" });
    expect(() => openClarityEvidence(key, "run-2", sealed!)).toThrow();
    expect(() => openClarityEvidence(key, "run-1", { ...sealed!, result: "not_evaluated" })).toThrow();
    expect(() => openVisualEvidence(key, "run-1", { ...sealed!, region: "bottom", sha256: sealed!.bodySha256 })).toThrow();
  });
});

describe("muestra sin correos ni códigos", () => {
  const sampleOf = (url: string, title: string) => buildClarityEvidenceRecord({
    url: "https://k.clarity.ms/collect", requestedAt: "2026-12-25T10:00:00.000Z", elapsedMs: 1,
    body: Buffer.from(JSON.stringify({
      e: ["0.7.0", 1, 0, 10, "proj", "u", "s", 1, 0, 0, 0, url], a: [[1, 1, 0, ["Agente"], 3, [title]]], p: [],
    })),
  }).sample!;

  it("recorta correos y códigos de la ruta y del título", () => {
    const sample = sampleOf("https://example.org/alta/ana.perez%40example.org/reset/9f8a7b6c5d4e3f2a1b0c9d8e",
      "Cuenta de ana.perez@example.org · eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig12345");

    expect(sample.pageUrl).toBe("https://example.org/alta/recortado/reset/recortado");
    expect(sample.title).toBe("Cuenta de [recortado] · [recortado]");
  });

  it("no toca una ruta ni un título corrientes", () => {
    const sample = sampleOf("https://example.org/blog/guia-de-cookies-2026", "Guía de cookies 2026");

    expect(sample).toMatchObject({ pageUrl: "https://example.org/blog/guia-de-cookies-2026", title: "Guía de cookies 2026" });
  });
});
