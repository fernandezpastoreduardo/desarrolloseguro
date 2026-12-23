import { describe, expect, it } from "vitest";
import {
  fillPublicAuditExaminedAddressV1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";

describe("public audit published copy v1: https_redirect_missing (variant A, dictamen 22)", () => {
  it("uses the approved title and the variant A sentence with the origin note", () => {
    const copy = resolvePublicAuditFindingCopyV1("https_redirect_missing");
    expect(copy.title).toBe("El sitio sirve su contenido mediante HTTP sin cifrar");
    expect(copy.description).toBe(
      "Durante el análisis se comprobó que, al acceder a [dirección examinada] mediante HTTP, el servidor sirvió contenido sin redirigir la conexión a HTTPS. " +
        "Este resultado describe el comportamiento del servidor ante una solicitud directa de la herramienta de análisis. " +
        "El comportamiento de un navegador que aplique una política HSTS puede ser diferente.",
    );
  });

  it("fills the examined address with the probed http URL of the report host", () => {
    const { description } = resolvePublicAuditFindingCopyV1("https_redirect_missing");
    expect(fillPublicAuditExaminedAddressV1(description, "example.org")).toContain(
      "al acceder a http://example.org/ mediante HTTP",
    );
    expect(fillPublicAuditExaminedAddressV1(description, "example.org")).not.toContain("[dirección examinada]");
  });

  it("leaves text without the placeholder unchanged", () => {
    const { description } = resolvePublicAuditFindingCopyV1("tls_obsolete_protocols_accepted");
    expect(fillPublicAuditExaminedAddressV1(description, "example.org")).toBe(description);
  });
});
