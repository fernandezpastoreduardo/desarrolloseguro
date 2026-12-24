import { describe, expect, it } from "vitest";
import { buildReviewRequestMail, ReviewMailHeaderError } from "./review-mail-message.js";

const REQUEST_ID = "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a";

function input(overrides: Partial<Parameters<typeof buildReviewRequestMail>[0]> = {}) {
  return {
    requestId: REQUEST_ID,
    hostname: "sitio-revision.com",
    contactEmail: "persona@example.com",
    reason: "Primera línea\nSegunda línea",
    requestType: "factual_error" as const,
    receivedAt: new Date("2026-12-24T10:15:00.000Z"),
    mailFrom: "formulario@example.test",
    mailTo: "contacto@example.test",
    ...overrides,
  };
}

function headersOf(data: string): Map<string, string> {
  const end = data.indexOf("\r\n\r\n");
  const headerBlock = data.slice(0, end);
  const headers = new Map<string, string>();
  for (const line of headerBlock.split("\r\n")) {
    const separator = line.indexOf(": ");
    headers.set(line.slice(0, separator), line.slice(separator + 2));
  }
  return headers;
}

function bodyOf(data: string): string {
  const end = data.indexOf("\r\n\r\n");
  return data.slice(end + 4);
}

describe("buildReviewRequestMail", () => {
  it("uses only configured addresses in the envelope", () => {
    const mail = buildReviewRequestMail(input());
    expect(mail.envelopeFrom).toBe("formulario@example.test");
    expect(mail.envelopeTo).toBe("contacto@example.test");
  });

  it("sets Reply-To to the validated requester address and the To header to the configured recipient", () => {
    const headers = headersOf(buildReviewRequestMail(input()).data);
    expect(headers.get("Reply-To")).toBe("persona@example.com");
    expect(headers.get("To")).toBe("contacto@example.test");
    expect(headers.get("From")).toBe("formulario@example.test");
  });

  it("uses the fixed subject template with the canonical domain, encoded as UTF-8", () => {
    const subject = headersOf(buildReviewRequestMail(input()).data).get("Subject");
    expect(subject).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
    const decoded = Buffer.from(subject!.slice("=?UTF-8?B?".length, -2), "base64").toString("utf8");
    expect(decoded).toBe("Nueva solicitud de revisión de informe — sitio-revision.com");
  });

  it("writes the literal body lines in UTF-8 base64 with the reason kept as text", () => {
    const data = buildReviewRequestMail(input()).data;
    const headers = headersOf(data);
    expect(headers.get("Content-Transfer-Encoding")).toBe("base64");
    expect(headers.get("Content-Type")).toBe("text/plain; charset=UTF-8");
    const body = Buffer.from(bodyOf(data).replace(/\r\n/g, ""), "base64").toString("utf8");
    expect(body).toBe(
      [
        "Se ha recibido una solicitud de revisión de informe.",
        "Dominio: sitio-revision.com",
        "Correo: persona@example.com",
        "Motivo: Primera línea",
        "Segunda línea",
        "Fecha y hora UTC: 2026-12-24T10:15:00.000Z",
        "Tipo: corrección",
        "",
        "No modificar ni retirar el informe sin registrar previamente la revisión, la decisión y la evidencia utilizada.",
      ].join("\n"),
    );
  });

  it("maps every request type to the internal label", () => {
    const labelOf = (requestType: Parameters<typeof buildReviewRequestMail>[0]["requestType"]) => {
      const body = Buffer.from(
        bodyOf(buildReviewRequestMail(input({ requestType })).data).replace(/\r\n/g, ""),
        "base64",
      ).toString("utf8");
      return body.split("\n").find((line) => line.startsWith("Tipo: "));
    };
    expect(labelOf("factual_error")).toBe("Tipo: corrección");
    expect(labelOf("personal_data_rectification")).toBe("Tipo: solicitud de derechos");
    expect(labelOf("personal_data_erasure")).toBe("Tipo: solicitud de derechos");
    expect(labelOf("other_review")).toBe("Tipo: otra");
  });

  it("rejects CR, LF or NUL in the reply address before building anything", () => {
    expect(() =>
      buildReviewRequestMail(input({ contactEmail: "persona@example.com\r\nBcc: x@example.com" })),
    ).toThrow(ReviewMailHeaderError);
    expect(() => buildReviewRequestMail(input({ contactEmail: "persona@example.com\u0000" }))).toThrow(
      "review_mail_header_rejected",
    );
  });

  it("rejects a canonical domain that carries a line break", () => {
    expect(() => buildReviewRequestMail(input({ hostname: "sitio.com\r\nBcc: x@example.com" }))).toThrow(
      ReviewMailHeaderError,
    );
  });

  it("rejects a configured envelope address that carries a line break", () => {
    expect(() =>
      buildReviewRequestMail(input({ mailTo: "contacto@example.test\nRCPT TO:<x@example.com>" })),
    ).toThrow(ReviewMailHeaderError);
  });

  it("never copies requester free text into a header", () => {
    const headers = headersOf(
      buildReviewRequestMail(input({ reason: "Motivo\r\nBcc: x@example.com" })).data,
    );
    expect([...headers.keys()]).not.toContain("Bcc");
    for (const value of headers.values()) {
      expect(value).not.toContain("Motivo");
    }
  });

  it("keeps the reason line breaks inside the encoded body and uses a stable Message-ID", () => {
    const data = buildReviewRequestMail(input({ reason: "Uno\r\n.\r\nDos" })).data;
    expect(data).not.toMatch(/\r\n\.\r\n/);
    expect(headersOf(data).get("Message-ID")).toBe(
      `<${REQUEST_ID}@example.test>`,
    );
  });
});
