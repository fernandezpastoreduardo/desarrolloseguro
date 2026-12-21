import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sha256HexV1 } from "./public-audit-luna-evidence-hash-v1.js";

describe("huella SHA-256 de fragmentos de evidencia", () => {
  it("coincide con el vector de prueba de SHA-256 para «abc»", () => {
    expect(sha256HexV1("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("coincide con el hash de la cadena vacía", () => {
    expect(sha256HexV1("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("codifica en UTF-8: la ñ se hashea como sus dos bytes UTF-8 (C3 B1)", () => {
    const utf8Bytes = createHash("sha256").update(Buffer.from([0xc3, 0xb1])).digest("hex");
    expect(sha256HexV1("ñ")).toBe(utf8Bytes);
  });

  it("es determinista y de 64 caracteres hexadecimales", () => {
    const first = sha256HexV1("Extracto de prueba");
    expect(sha256HexV1("Extracto de prueba")).toBe(first);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cambia con cualquier diferencia en el texto", () => {
    expect(sha256HexV1("ana@ejemplo.es")).not.toBe(sha256HexV1("ana@ejemplo.eS"));
  });

  it("rechaza una entrada que no es texto", () => {
    expect(() => sha256HexV1(612345678 as unknown as string)).toThrow(TypeError);
  });
});
