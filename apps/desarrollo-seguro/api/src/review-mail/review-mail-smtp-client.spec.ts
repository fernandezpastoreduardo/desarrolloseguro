import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createNetServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer, TLSSocket } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ReviewMailConfig } from "./review-mail-config.js";
import type { BuiltReviewMail } from "./review-mail-message.js";
import { ReviewMailSendError, ReviewMailSmtpClient } from "./review-mail-smtp-client.js";

/*
 * Servidor SMTP falso en loopback. Credenciales sintéticas; el certificado es autofirmado y se genera
 * dentro de un directorio temporal de esta prueba. Nada sale de 127.0.0.1.
 */

const SYNTHETIC_USER = "form-synthetic-user";
const SYNTHETIC_PASSWORD = "form-synthetic-password-smtp-9d2";

type FakeOptions = {
  implicitTls?: boolean;
  offerStarttls?: boolean;
  authMechanisms?: string[];
  authAccepted?: boolean;
  greeting?: string;
  neverGreet?: boolean;
  replies?: Partial<Record<"EHLO" | "MAIL" | "RCPT" | "DATA" | "AUTH", string>>;
};

type Transcript = {
  verbs: string[];
  auth: { mechanism?: string; user?: string; password?: string };
  envelopeFrom?: string;
  envelopeTo: string[];
  data?: string;
};

type FakeServer = {
  port: number;
  transcript: Transcript;
  close(): Promise<void>;
};

let certificateDirectory: string;
let certificatePem: string;
let keyPem: string;

beforeAll(async () => {
  certificateDirectory = await mkdtemp(join(tmpdir(), "form-smtp-test-"));
  const key = join(certificateDirectory, "key.pem");
  const cert = join(certificateDirectory, "cert.pem");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", key, "-out", cert, "-days", "1",
    "-subj", "/CN=127.0.0.1",
    "-addext", "subjectAltName=IP:127.0.0.1",
  ], { stdio: "ignore" });
  certificatePem = readFileSync(cert, "utf8");
  keyPem = readFileSync(key, "utf8");
});

afterAll(async () => {
  await rm(certificateDirectory, { recursive: true, force: true });
});

function emptyTranscript(): Transcript {
  return { verbs: [], auth: {}, envelopeTo: [] };
}

function startFakeServer(options: FakeOptions = {}): Promise<FakeServer> {
  const transcript = emptyTranscript();
  const handle = (socket: Socket | TLSSocket) => serveConnection(socket, options, transcript);
  const server: Server = options.implicitTls
    ? createTlsServer({ key: keyPem, cert: certificatePem }, handle as never)
    : createNetServer(handle as never);
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolve({
        port,
        transcript,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

function serveConnection(
  raw: Socket | TLSSocket,
  options: FakeOptions,
  transcript: Transcript,
): void {
  let current: Socket | TLSSocket = raw;
  let secure = options.implicitTls === true;
  let buffer = "";
  let mode: "command" | "login_user" | "login_password" | "data" = "command";
  let dataLines: string[] = [];

  const write = (text: string) => current.write(text);

  const onData = (chunk: Buffer | string) => {
    buffer += chunk.toString();
    let index = buffer.indexOf("\r\n");
    while (index !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      handleLine(line);
      index = buffer.indexOf("\r\n");
    }
  };

  const attach = (socket: Socket | TLSSocket) => {
    current = socket;
    socket.setEncoding("utf8");
    socket.on("data", onData);
    socket.on("error", () => undefined);
  };

  const handleLine = (line: string) => {
    if (mode === "data") {
      if (line === ".") {
        transcript.data = dataLines.join("\r\n") + "\r\n";
        dataLines = [];
        mode = "command";
        write(options.replies?.DATA ?? "250 2.0.0 queued\r\n");
        return;
      }
      dataLines.push(line.startsWith("..") ? line.slice(1) : line);
      return;
    }
    if (mode === "login_user") {
      transcript.auth.user = Buffer.from(line, "base64").toString("utf8");
      mode = "login_password";
      write("334 UGFzc3dvcmQ6\r\n");
      return;
    }
    if (mode === "login_password") {
      transcript.auth.password = Buffer.from(line, "base64").toString("utf8");
      mode = "command";
      finishAuth();
      return;
    }
    const [verb = "", ...rest] = line.split(" ");
    const upper = verb.toUpperCase();
    transcript.verbs.push(upper);
    if (upper === "EHLO" || upper === "LHLO") {
      write(ehloReply());
    } else if (upper === "STARTTLS") {
      upgradeToTls();
    } else if (upper === "AUTH") {
      const mechanism = (rest[0] ?? "").toUpperCase();
      transcript.auth.mechanism = mechanism;
      if (mechanism === "PLAIN") {
        const decoded = Buffer.from(rest[1] ?? "", "base64").toString("utf8").split("\0");
        transcript.auth.user = decoded[1];
        transcript.auth.password = decoded[2];
        finishAuth();
      } else if (mechanism === "LOGIN") {
        mode = "login_user";
        write("334 VXNlcm5hbWU6\r\n");
      } else {
        write("504 5.5.4 mechanism not supported\r\n");
      }
    } else if (upper === "MAIL") {
      transcript.envelopeFrom = /<([^>]*)>/.exec(line)?.[1];
      write(options.replies?.MAIL ?? "250 2.1.0 sender ok\r\n");
    } else if (upper === "RCPT") {
      transcript.envelopeTo.push(/<([^>]*)>/.exec(line)?.[1] ?? "");
      write(options.replies?.RCPT ?? "250 2.1.5 recipient ok\r\n");
    } else if (upper === "DATA") {
      mode = "data";
      dataLines = [];
      write("354 end with <CRLF>.<CRLF>\r\n");
    } else if (upper === "QUIT") {
      write("221 2.0.0 bye\r\n");
      current.end();
    } else {
      write("500 5.5.1 unknown\r\n");
    }
  };

  const finishAuth = () => {
    const accepted = options.authAccepted !== false;
    write(accepted ? "235 2.7.0 authenticated\r\n" : "535 5.7.8 authentication failed\r\n");
  };

  const ehloReply = (): string => {
    if (options.replies?.EHLO) return options.replies.EHLO;
    const lines = ["250-fake.test"];
    if (!secure && options.offerStarttls !== false) lines.push("250-STARTTLS");
    if (secure) {
      lines.push(`250-AUTH ${(options.authMechanisms ?? ["PLAIN", "LOGIN"]).join(" ")}`);
    }
    lines.push("250 8BITMIME");
    return lines.map((line) => `${line}\r\n`).join("");
  };

  const upgradeToTls = () => {
    if (options.offerStarttls === false || secure) {
      write("454 4.7.0 tls not available\r\n");
      return;
    }
    write("220 2.0.0 ready to start tls\r\n");
    const plain = current as Socket;
    plain.removeAllListeners("data");
    const tlsSocket = new TLSSocket(plain, { isServer: true, key: keyPem, cert: certificatePem });
    secure = true;
    attach(tlsSocket);
  };

  if (options.neverGreet) return;
  attach(raw);
  write(options.greeting ?? "220 fake.test ESMTP ready\r\n");
}

function configFor(port: number, security: "starttls" | "implicit_tls", password = SYNTHETIC_PASSWORD): ReviewMailConfig {
  return {
    host: "127.0.0.1",
    port,
    security,
    user: SYNTHETIC_USER,
    password,
    mailFrom: "formulario@example.test",
    mailTo: "contacto@example.test",
  };
}

function mail(data = "Subject: prueba\r\n\r\ncuerpo sintético\r\n"): BuiltReviewMail {
  return { envelopeFrom: "formulario@example.test", envelopeTo: "contacto@example.test", data };
}

async function sendError(
  client: ReviewMailSmtpClient,
  message: BuiltReviewMail,
): Promise<ReviewMailSendError> {
  try {
    await client.send(message);
  } catch (error) {
    if (error instanceof ReviewMailSendError) return error;
    throw error;
  }
  throw new Error("expected_send_error");
}

describe("ReviewMailSmtpClient", () => {
  const servers: FakeServer[] = [];
  const track = async (options: FakeOptions) => {
    const server = await startFakeServer(options);
    servers.push(server);
    return server;
  };

  afterAll(async () => {
    await Promise.all(servers.map((server) => server.close()));
  });

  it("delivers over STARTTLS after TLS, authenticates, and sends the message with dot-stuffing undone", async () => {
    const server = await track({});
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    await client.send(mail("Subject: prueba\r\n\r\n.punto al inicio\r\nfin\r\n"));

    expect(server.transcript.verbs).toEqual([
      "EHLO",
      "STARTTLS",
      "EHLO",
      "AUTH",
      "MAIL",
      "RCPT",
      "DATA",
      "QUIT",
    ]);
    expect(server.transcript.auth).toEqual({
      mechanism: "PLAIN",
      user: SYNTHETIC_USER,
      password: SYNTHETIC_PASSWORD,
    });
    expect(server.transcript.envelopeFrom).toBe("formulario@example.test");
    expect(server.transcript.envelopeTo).toEqual(["contacto@example.test"]);
    expect(server.transcript.data).toBe("Subject: prueba\r\n\r\n.punto al inicio\r\nfin\r\n");
  });

  it("delivers over implicit TLS without any STARTTLS step", async () => {
    const server = await track({ implicitTls: true });
    const client = new ReviewMailSmtpClient(configFor(server.port, "implicit_tls"), {
      trustedCertificateAuthority: certificatePem,
    });

    await client.send(mail());

    expect(server.transcript.verbs).toEqual(["EHLO", "AUTH", "MAIL", "RCPT", "DATA", "QUIT"]);
    expect(server.transcript.data).toBe("Subject: prueba\r\n\r\ncuerpo sintético\r\n");
  });

  it("refuses to authenticate or send when the server does not offer STARTTLS", async () => {
    const server = await track({ offerStarttls: false });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("starttls_not_offered");
    expect(error.retryable).toBe(false);
    expect(server.transcript.verbs).toEqual(["EHLO"]);
    expect(server.transcript.auth).toEqual({});
    expect(server.transcript.data).toBeUndefined();
  });

  it("fails before any credential or content when the certificate is not trusted", async () => {
    const server = await track({});
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"));

    const error = await sendError(client, mail());

    expect(error.code).toBe("tls_certificate_invalid");
    expect(error.retryable).toBe(false);
    expect(server.transcript.auth).toEqual({});
    expect(server.transcript.envelopeFrom).toBeUndefined();
    expect(server.transcript.data).toBeUndefined();
  });

  it("fails the same way on implicit TLS when the certificate is not trusted", async () => {
    const server = await track({ implicitTls: true });
    const client = new ReviewMailSmtpClient(configFor(server.port, "implicit_tls"));

    const error = await sendError(client, mail());

    expect(error.code).toBe("tls_certificate_invalid");
    expect(server.transcript.auth).toEqual({});
    expect(server.transcript.data).toBeUndefined();
  });

  it("treats a 421 greeting as temporary and retryable", async () => {
    const server = await track({ greeting: "421 4.3.2 service not available\r\n" });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("temporary_server_error");
    expect(error.retryable).toBe(true);
    expect(server.transcript.data).toBeUndefined();
  });

  it("treats a 4xx reply to MAIL FROM as retryable", async () => {
    const server = await track({ replies: { MAIL: "451 4.3.0 try later\r\n" } });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("temporary_server_error");
    expect(error.retryable).toBe(true);
    expect(server.transcript.data).toBeUndefined();
  });

  it("treats a 4xx reply to DATA as retryable and keeps the message unsent", async () => {
    const server = await track({ replies: { DATA: "452 4.3.1 insufficient storage\r\n" } });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("temporary_server_error");
    expect(error.retryable).toBe(true);
  });

  it("classifies a rejected login as permanent and sends nothing after it", async () => {
    const server = await track({ authAccepted: false });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("auth_failed");
    expect(error.retryable).toBe(false);
    expect(server.transcript.envelopeFrom).toBeUndefined();
    expect(server.transcript.data).toBeUndefined();
  });

  it("uses LOGIN when PLAIN is not advertised and fails closed when neither is", async () => {
    const login = await track({ authMechanisms: ["LOGIN"] });
    await new ReviewMailSmtpClient(configFor(login.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    }).send(mail());
    expect(login.transcript.auth).toEqual({
      mechanism: "LOGIN",
      user: SYNTHETIC_USER,
      password: SYNTHETIC_PASSWORD,
    });

    const none = await track({ authMechanisms: ["CRAM-MD5"] });
    const error = await sendError(
      new ReviewMailSmtpClient(configFor(none.port, "starttls"), {
        trustedCertificateAuthority: certificatePem,
      }),
      mail(),
    );
    expect(error.code).toBe("auth_mechanism_unsupported");
    expect(error.retryable).toBe(false);
    expect(none.transcript.auth).toEqual({});
  });

  it("classifies a rejected recipient as permanent", async () => {
    const server = await track({ replies: { RCPT: "550 5.1.1 no such user\r\n" } });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("recipient_rejected");
    expect(error.retryable).toBe(false);
  });

  it("times out a server that never greets and reports a retryable timeout", async () => {
    const server = await track({ neverGreet: true });
    const client = new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
      trustedCertificateAuthority: certificatePem,
      connectTimeoutMs: 200,
      sessionTimeoutMs: 1000,
    });

    const error = await sendError(client, mail());

    expect(error.code).toBe("timeout");
    expect(error.retryable).toBe(true);
  });

  it("reports a refused connection as a retryable network error", async () => {
    const probe = await track({});
    const { port } = probe;
    await probe.close();
    servers.splice(servers.indexOf(probe), 1);

    const error = await sendError(
      new ReviewMailSmtpClient(configFor(port, "starttls"), {
        trustedCertificateAuthority: certificatePem,
      }),
      mail(),
    );

    expect(error.code).toBe("network_error");
    expect(error.retryable).toBe(true);
  });

  it("never puts the password in the error text", async () => {
    const server = await track({ authAccepted: false });
    const error = await sendError(
      new ReviewMailSmtpClient(configFor(server.port, "starttls"), {
        trustedCertificateAuthority: certificatePem,
      }),
      mail(),
    );

    expect(error.message).not.toContain(SYNTHETIC_PASSWORD);
    expect(error.message).not.toContain(SYNTHETIC_USER);
  });
});
