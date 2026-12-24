import { readFile, stat } from "node:fs/promises";
import { containsControlCharacter } from "./control-characters.js";

export type ReviewMailSecurity = "starttls" | "implicit_tls";

export type ReviewMailConfig = {
  host: string;
  port: number;
  security: ReviewMailSecurity;
  user: string;
  password: string;
  mailFrom: string;
  mailTo: string;
};

/** Error de arranque que nombra solo la variable afectada; nunca su valor. */
export class ReviewMailConfigError extends Error {
  constructor(readonly variable: string) {
    super("review_mail_config_invalid");
    this.name = "ReviewMailConfigError";
  }
}

const REQUIRED_PORT_BY_SECURITY: Record<ReviewMailSecurity, number> = {
  starttls: 587,
  implicit_tls: 465,
};
const HOST_PATTERN = /^[A-Za-z0-9.-]{1,253}$/u;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/u;
const PASSWORD_FILE_GROUP_OR_OTHER_BITS = 0o077;

/**
 * Resuelve la configuración SMTP. Sin valores por defecto: cualquier variable ausente o inválida
 * detiene el arranque. La contraseña solo llega desde un fichero; nunca desde una variable.
 */
export async function resolveReviewMailConfig(
  environment: NodeJS.ProcessEnv,
  readSecret: (path: string) => Promise<string> = readReviewMailPasswordFile,
): Promise<ReviewMailConfig> {
  const host = requiredText(environment, "DS_REQUEST_SMTP_HOST");
  if (!HOST_PATTERN.test(host)) throw new ReviewMailConfigError("DS_REQUEST_SMTP_HOST");

  const security = requiredText(environment, "DS_REQUEST_SMTP_SECURITY");
  if (security !== "starttls" && security !== "implicit_tls") {
    throw new ReviewMailConfigError("DS_REQUEST_SMTP_SECURITY");
  }

  const portText = requiredText(environment, "DS_REQUEST_SMTP_PORT");
  const port = Number(portText);
  if (!/^\d{1,5}$/u.test(portText) || port !== REQUIRED_PORT_BY_SECURITY[security]) {
    throw new ReviewMailConfigError("DS_REQUEST_SMTP_PORT");
  }

  const user = requiredText(environment, "DS_REQUEST_SMTP_USER");
  if (containsControlCharacter(user)) throw new ReviewMailConfigError("DS_REQUEST_SMTP_USER");

  if (environment.DS_REQUEST_SMTP_PASSWORD !== undefined) {
    throw new ReviewMailConfigError("DS_REQUEST_SMTP_PASSWORD");
  }
  const passwordFile = requiredText(environment, "DS_REQUEST_SMTP_PASSWORD_FILE");
  const password = await readPasswordOrFail(passwordFile, readSecret);

  const mailFrom = requiredAddress(environment, "DS_REQUEST_MAIL_FROM");
  const mailTo = requiredAddress(environment, "DS_REQUEST_MAIL_TO");

  return { host, port, security, user, password, mailFrom, mailTo };
}

/**
 * Lee el secreto. Rechaza un fichero legible por grupo u otros: el secreto es del operador y debe quedar
 * solo para su propietario. Devuelve el contenido sin el salto de línea final.
 */
export async function readReviewMailPasswordFile(path: string): Promise<string> {
  const info = await stat(path);
  if ((info.mode & PASSWORD_FILE_GROUP_OR_OTHER_BITS) !== 0) {
    throw new Error("review_mail_password_file_permissions");
  }
  return stripFinalNewline(await readFile(path, "utf8"));
}

async function readPasswordOrFail(
  passwordFile: string,
  readSecret: (path: string) => Promise<string>,
): Promise<string> {
  let raw: string;
  try {
    raw = await readSecret(passwordFile);
  } catch {
    throw new ReviewMailConfigError("DS_REQUEST_SMTP_PASSWORD_FILE");
  }
  const password = stripFinalNewline(raw);
  if (password.length === 0 || containsControlCharacter(password)) {
    throw new ReviewMailConfigError("DS_REQUEST_SMTP_PASSWORD_FILE");
  }
  return password;
}

function requiredText(environment: NodeJS.ProcessEnv, variable: string): string {
  const value = environment[variable];
  if (value === undefined || value.trim() === "") throw new ReviewMailConfigError(variable);
  return value.trim();
}

function requiredAddress(environment: NodeJS.ProcessEnv, variable: string): string {
  const value = requiredText(environment, variable);
  if (containsControlCharacter(value) || !EMAIL_PATTERN.test(value) || value.length > 254) {
    throw new ReviewMailConfigError(variable);
  }
  return value;
}

function stripFinalNewline(value: string): string {
  return value.replace(/\r?\n$/u, "");
}
