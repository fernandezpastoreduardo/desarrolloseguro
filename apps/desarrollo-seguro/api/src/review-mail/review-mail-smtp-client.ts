import { connect as connectTcp, isIP, type Socket } from "node:net";
import { connect as connectTls, type TLSSocket } from "node:tls";
import { StringDecoder } from "node:string_decoder";
import type { ReviewMailConfig } from "./review-mail-config.js";
import { containsHeaderBreak } from "./control-characters.js";
import { ReviewMailHeaderError, type BuiltReviewMail } from "./review-mail-message.js";

/*
 * Cliente SMTP mínimo para el correo interno de solicitudes. Sin dependencias: solo node:net y node:tls.
 * Orden fijo: canal cifrado y verificado (TLS implícito, o STARTTLS con comprobación previa) → EHLO → AUTH →
 * MAIL → RCPT → DATA → QUIT. Ninguna credencial ni contenido sale antes de que el canal esté cifrado.
 */

export type ReviewMailSendErrorCode =
  | "network_error"
  | "timeout"
  | "protocol_error"
  | "temporary_server_error"
  | "permanent_server_error"
  | "starttls_not_offered"
  | "tls_certificate_invalid"
  | "tls_handshake_failed"
  | "auth_mechanism_unsupported"
  | "auth_failed"
  | "sender_rejected"
  | "recipient_rejected";

/** Error clasificado: lleva solo un código cerrado, nunca host, usuario, contraseña ni contenido. */
export class ReviewMailSendError extends Error {
  constructor(
    readonly code: ReviewMailSendErrorCode,
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = "ReviewMailSendError";
  }
}

export type ReviewMailSmtpOptions = {
  /** Solo para pruebas: autoridad de certificación adicional. Nunca se toma del entorno. */
  trustedCertificateAuthority?: string | Buffer;
  connectTimeoutMs?: number;
  sessionTimeoutMs?: number;
};

const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;
const DEFAULT_SESSION_TIMEOUT_MS = 30_000;
const CRLF = "\r\n";
const CERTIFICATE_ERROR_PATTERN = /CERT|SELF_SIGNED|ALTNAME|ISSUER|CHAIN/u;
const REPLY_PATTERN = /^(\d{3})([ -])/u;

export class ReviewMailSmtpClient {
  private readonly connectTimeoutMs: number;
  private readonly sessionTimeoutMs: number;

  constructor(
    private readonly config: ReviewMailConfig,
    private readonly options: ReviewMailSmtpOptions = {},
  ) {
    this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.sessionTimeoutMs = options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS;
  }

  async send(mail: BuiltReviewMail): Promise<void> {
    assertEnvelopeSafe(mail);
    const session = new SmtpSession(this.config, this.options, this.connectTimeoutMs, this.sessionTimeoutMs);
    try {
      await session.deliver(mail);
    } finally {
      session.destroy();
    }
  }
}

class SmtpSession {
  private readonly sockets: Array<Socket | TLSSocket> = [];
  private channel: LineChannel | null = null;
  private readonly deadline: number;

  constructor(
    private readonly config: ReviewMailConfig,
    private readonly options: ReviewMailSmtpOptions,
    private readonly connectTimeoutMs: number,
    sessionTimeoutMs: number,
  ) {
    this.deadline = Date.now() + sessionTimeoutMs;
  }

  async deliver(mail: BuiltReviewMail): Promise<void> {
    const capabilities = await this.openSecureChannel();
    await this.authenticate(capabilities);
    await this.command(`MAIL FROM:<${mail.envelopeFrom}>`, [250], "sender_rejected");
    await this.command(`RCPT TO:<${mail.envelopeTo}>`, [250, 251], "recipient_rejected");
    await this.command("DATA", [354], "permanent_server_error");
    this.current().write(`${dotStuff(mail.data)}.${CRLF}`);
    expectReply(await this.within(() => this.current().readReply()), [250], "permanent_server_error");
    await this.quit();
  }

  /** Cierra todos los sockets abiertos por esta sesión. Idempotente. */
  destroy(): void {
    for (const socket of this.sockets) socket.destroy();
    this.sockets.length = 0;
    this.channel = null;
  }

  /**
   * Deja el canal cifrado y verificado y devuelve las extensiones EHLO del canal cifrado.
   * En STARTTLS, el EHLO previo solo sirve para comprobar que el servidor ofrece STARTTLS.
   */
  private async openSecureChannel(): Promise<string[]> {
    if (this.config.security === "implicit_tls") {
      const socket = await this.within(() => connectImplicitTls(this.config, this.options, this.track));
      this.adopt(socket);
      expectReply(await this.within(() => this.current().readReply()), [220], "permanent_server_error");
      return this.ehlo();
    }

    const plain = await this.within(() => connectPlain(this.config, this.track));
    this.adopt(plain);
    expectReply(await this.within(() => this.current().readReply()), [220], "permanent_server_error");
    const offered = await this.ehlo();
    if (!offered.includes("STARTTLS")) throw new ReviewMailSendError("starttls_not_offered", false);

    await this.command("STARTTLS", [220], "starttls_not_offered");
    const secure = await this.within(() => upgradeToTls(plain, this.config, this.options, this.track));
    this.adopt(secure);
    return this.ehlo();
  }

  private async ehlo(): Promise<string[]> {
    const reply = await this.command(`EHLO ${ehloName(this.config.mailFrom)}`, [250], "permanent_server_error");
    return reply.lines.flatMap((line) => line.slice(4).trim().toUpperCase().split(/\s+/u));
  }

  private async authenticate(capabilities: string[]): Promise<void> {
    if (capabilities.includes("PLAIN")) {
      const initial = Buffer.from(`\u0000${this.config.user}\u0000${this.config.password}`, "utf8").toString("base64");
      await this.command(`AUTH PLAIN ${initial}`, [235], "auth_failed");
      return;
    }
    if (capabilities.includes("LOGIN")) {
      await this.command("AUTH LOGIN", [334], "auth_failed");
      await this.command(Buffer.from(this.config.user, "utf8").toString("base64"), [334], "auth_failed");
      await this.command(Buffer.from(this.config.password, "utf8").toString("base64"), [235], "auth_failed");
      return;
    }
    throw new ReviewMailSendError("auth_mechanism_unsupported", false);
  }

  private async quit(): Promise<void> {
    // Mejor esfuerzo: el mensaje ya tiene la confirmación 250; un fallo al cerrar no cambia el resultado.
    try {
      this.current().write(`QUIT${CRLF}`);
      await this.within(() => this.current().readReply());
    } catch {
      // Sin acción: la entrega ya está confirmada y la sesión se destruye en `finally`.
    }
  }

  private async command(line: string, okCodes: number[], failure: ReviewMailSendErrorCode): Promise<SmtpReply> {
    this.current().write(`${line}${CRLF}`);
    const reply = await this.within(() => this.current().readReply());
    expectReply(reply, okCodes, failure);
    return reply;
  }

  private current(): LineChannel {
    if (this.channel === null) throw new ReviewMailSendError("protocol_error", true);
    return this.channel;
  }

  private adopt(socket: Socket | TLSSocket): void {
    this.channel = new LineChannel(socket);
  }

  private readonly track = (socket: Socket | TLSSocket): void => {
    this.sockets.push(socket);
  };

  private remainingMs(): number {
    return Math.max(1, this.deadline - Date.now());
  }

  /**
   * Limita una operación al tiempo restante de la sesión (o al de conexión, si es menor). Al agotarse,
   * destruye los sockets y falla como timeout reintentable.
   */
  private async within<T>(operation: () => Promise<T>, limitMs = this.connectTimeoutMs): Promise<T> {
    const budget = Math.max(1, Math.min(limitMs, this.remainingMs()));
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        this.destroy();
        reject(new ReviewMailSendError("timeout", true));
      }, budget);
    });
    try {
      return await Promise.race([operation(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}

type SmtpReply = { code: number; lines: string[] };

/** Lee líneas de un socket y las entrega como respuestas SMTP completas. Decodifica UTF-8 sin partir caracteres. */
class LineChannel {
  private buffer = "";
  private readonly lines: string[] = [];
  private readonly decoder = new StringDecoder("utf8");
  private waiter: { resolve(line: string): void; reject(error: unknown): void } | null = null;
  private failure: ReviewMailSendError | null = null;

  constructor(private readonly socket: Socket | TLSSocket) {
    socket.on("data", (chunk: Buffer) => this.push(this.decoder.write(chunk)));
    socket.on("error", () => this.fail(networkError()));
    socket.on("close", () => this.fail(networkError()));
  }

  write(text: string): void {
    this.socket.write(text);
  }

  async readReply(): Promise<SmtpReply> {
    const lines: string[] = [];
    for (;;) {
      const line = await this.nextLine();
      const match = REPLY_PATTERN.exec(line);
      if (match === null) throw new ReviewMailSendError("protocol_error", true);
      lines.push(line);
      if (match[2] === " ") return { code: Number(match[1]), lines };
    }
  }

  private nextLine(): Promise<string> {
    const line = this.lines.shift();
    if (line !== undefined) return Promise.resolve(line);
    if (this.failure !== null) return Promise.reject(this.failure);
    return new Promise<string>((resolve, reject) => {
      this.waiter = { resolve, reject };
    });
  }

  private push(text: string): void {
    this.buffer += text;
    let index = this.buffer.indexOf(CRLF);
    while (index !== -1) {
      this.lines.push(this.buffer.slice(0, index));
      this.buffer = this.buffer.slice(index + 2);
      index = this.buffer.indexOf(CRLF);
    }
    if (this.waiter !== null && this.lines.length > 0) {
      const waiter = this.waiter;
      this.waiter = null;
      waiter.resolve(this.lines.shift()!);
    }
  }

  private fail(error: ReviewMailSendError): void {
    this.failure ??= error;
    if (this.waiter !== null) {
      const waiter = this.waiter;
      this.waiter = null;
      waiter.reject(this.failure);
    }
  }
}

function connectPlain(config: ReviewMailConfig, track: (socket: Socket) => void): Promise<Socket> {
  return new Promise<Socket>((resolve, reject) => {
    const socket = connectTcp({ host: config.host, port: config.port });
    track(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("error", () => reject(networkError()));
  });
}

function connectImplicitTls(
  config: ReviewMailConfig,
  options: ReviewMailSmtpOptions,
  track: (socket: TLSSocket) => void,
): Promise<TLSSocket> {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connectTls({
      host: config.host,
      port: config.port,
      servername: serverName(config.host),
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
      ca: options.trustedCertificateAuthority,
    });
    track(socket);
    socket.once("secureConnect", () => resolve(socket));
    socket.once("error", (error: NodeJS.ErrnoException) => reject(classifyTlsError(error)));
  });
}

/** Sube el socket plano a TLS. Debe hacerse antes de leer más datos del socket plano. */
function upgradeToTls(
  plain: Socket,
  config: ReviewMailConfig,
  options: ReviewMailSmtpOptions,
  track: (socket: TLSSocket) => void,
): Promise<TLSSocket> {
  return new Promise<TLSSocket>((resolve, reject) => {
    plain.removeAllListeners("data");
    const secure = connectTls({
      socket: plain,
      host: config.host,
      servername: serverName(config.host),
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
      ca: options.trustedCertificateAuthority,
    });
    track(secure);
    secure.once("secureConnect", () => resolve(secure));
    secure.once("error", (error: NodeJS.ErrnoException) => reject(classifyTlsError(error)));
  });
}

function expectReply(reply: SmtpReply, okCodes: number[], failure: ReviewMailSendErrorCode): void {
  if (okCodes.includes(reply.code)) return;
  if (reply.code >= 400 && reply.code < 500) throw new ReviewMailSendError("temporary_server_error", true);
  throw new ReviewMailSendError(failure, false);
}

function classifyTlsError(error: NodeJS.ErrnoException): ReviewMailSendError {
  const code = typeof error.code === "string" ? error.code : "";
  if (CERTIFICATE_ERROR_PATTERN.test(code)) return new ReviewMailSendError("tls_certificate_invalid", false);
  return new ReviewMailSendError("tls_handshake_failed", true);
}

/** Fallo de red o de socket: reintentable. El código del sistema no se conserva. */
function networkError(): ReviewMailSendError {
  return new ReviewMailSendError("network_error", true);
}

function assertEnvelopeSafe(mail: BuiltReviewMail): void {
  if (containsHeaderBreak(mail.envelopeFrom)) throw new ReviewMailHeaderError("envelopeFrom");
  if (containsHeaderBreak(mail.envelopeTo)) throw new ReviewMailHeaderError("envelopeTo");
}

/** Escapa el punto inicial de cada línea (RFC 5321, dot-stuffing). */
function dotStuff(data: string): string {
  const normalized = data.endsWith(CRLF) ? data : `${data}${CRLF}`;
  return normalized
    .split(CRLF)
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join(CRLF);
}

function ehloName(mailFrom: string): string {
  return mailFrom.slice(mailFrom.indexOf("@") + 1);
}

function serverName(host: string): string | undefined {
  return isIP(host) === 0 ? host : undefined;
}
