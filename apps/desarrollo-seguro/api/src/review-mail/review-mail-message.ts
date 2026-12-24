import type { ReviewRequestType } from "../public-review-request/public-review-request-validation.js";
import { containsHeaderBreak } from "./control-characters.js";

/** Cabecera o sobre con CR, LF o NUL: se rechaza, nunca se limpia en silencio. */
export class ReviewMailHeaderError extends Error {
  constructor(readonly field: string) {
    super("review_mail_header_rejected");
    this.name = "ReviewMailHeaderError";
  }
}

export type BuiltReviewMail = {
  envelopeFrom: string;
  envelopeTo: string;
  /** Cabeceras, línea en blanco y cuerpo, terminados en CRLF. Sin el punto final del DATA. */
  data: string;
};

export type ReviewRequestMailInput = {
  requestId: string;
  hostname: string;
  contactEmail: string;
  reason: string;
  requestType: ReviewRequestType;
  receivedAt: Date;
  mailFrom: string;
  mailTo: string;
};

/** Etiquetas internas. Conflicto abierto (spec §16.7): el tipo del correo interno aún no se ha unificado. */
const INTERNAL_TYPE_LABEL: Record<ReviewRequestType, string> = {
  factual_error: "corrección",
  personal_data_rectification: "solicitud de derechos",
  personal_data_erasure: "solicitud de derechos",
  other_review: "otra",
};

const SUBJECT_PREFIX = "Nueva solicitud de revisión de informe — ";
const BASE64_LINE_LENGTH = 76;

/** Construye el correo interno de la solicitud. El motivo va en el cuerpo, nunca en una cabecera. */
export function buildReviewRequestMail(input: ReviewRequestMailInput): BuiltReviewMail {
  assertHeaderSafe("mailFrom", input.mailFrom);
  assertHeaderSafe("mailTo", input.mailTo);
  assertHeaderSafe("contactEmail", input.contactEmail);
  assertHeaderSafe("hostname", input.hostname);
  assertHeaderSafe("requestId", input.requestId);

  const mailDomain = input.mailFrom.slice(input.mailFrom.indexOf("@") + 1);
  const subject = `=?UTF-8?B?${encodeBase64(SUBJECT_PREFIX + input.hostname)}?=`;
  const headers = [
    ["From", input.mailFrom],
    ["To", input.mailTo],
    ["Reply-To", input.contactEmail],
    ["Subject", subject],
    ["Date", input.receivedAt.toUTCString()],
    ["Message-ID", `<${input.requestId}@${mailDomain}>`],
    ["MIME-Version", "1.0"],
    ["Content-Type", "text/plain; charset=UTF-8"],
    ["Content-Transfer-Encoding", "base64"],
  ];
  const headerBlock = headers.map(([name, value]) => `${name}: ${value}\r\n`).join("");
  const body = buildBody(input);

  return {
    envelopeFrom: input.mailFrom,
    envelopeTo: input.mailTo,
    data: `${headerBlock}\r\n${wrapBase64(encodeBase64(body))}\r\n`,
  };
}

function buildBody(input: ReviewRequestMailInput): string {
  const reason = input.reason.replace(/\r\n?/gu, "\n");
  return [
    "Se ha recibido una solicitud de revisión de informe.",
    `Dominio: ${input.hostname}`,
    `Correo: ${input.contactEmail}`,
    `Motivo: ${reason}`,
    `Fecha y hora UTC: ${input.receivedAt.toISOString()}`,
    `Tipo: ${INTERNAL_TYPE_LABEL[input.requestType]}`,
    "",
    "No modificar ni retirar el informe sin registrar previamente la revisión, la decisión y la evidencia utilizada.",
  ].join("\n");
}

function assertHeaderSafe(field: string, value: string): void {
  if (containsHeaderBreak(value)) throw new ReviewMailHeaderError(field);
}

function encodeBase64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

function wrapBase64(encoded: string): string {
  const lines: string[] = [];
  for (let index = 0; index < encoded.length; index += BASE64_LINE_LENGTH) {
    lines.push(encoded.slice(index, index + BASE64_LINE_LENGTH));
  }
  return lines.join("\r\n");
}
