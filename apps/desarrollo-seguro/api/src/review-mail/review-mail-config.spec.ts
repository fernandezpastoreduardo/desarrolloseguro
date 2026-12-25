import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ReviewMailConfigError,
  readReviewMailPasswordFile,
  resolveReviewMailConfig,
} from "./review-mail-config.js";

const SYNTHETIC_PASSWORD = "form-synthetic-password-7c1";

function completeEnvironment(): NodeJS.ProcessEnv {
  return {
    DS_REQUEST_SMTP_HOST: "smtp.example.test",
    DS_REQUEST_SMTP_PORT: "587",
    DS_REQUEST_SMTP_SECURITY: "starttls",
    DS_REQUEST_SMTP_USER: "form-user",
    DS_REQUEST_SMTP_PASSWORD_FILE: "/run/test-secrets/form-smtp-password",
    DS_REQUEST_MAIL_FROM: "formulario@example.test",
    DS_REQUEST_MAIL_TO: "contacto@example.test",
  };
}

const readSecret = async () => `${SYNTHETIC_PASSWORD}\n`;

async function expectConfigError(
  environment: NodeJS.ProcessEnv,
  variable: string,
  secret: () => Promise<string> = readSecret,
): Promise<void> {
  const error = await resolveReviewMailConfig(environment, secret).then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ReviewMailConfigError);
  expect((error as ReviewMailConfigError).variable).toBe(variable);
  expect((error as Error).message).toBe("review_mail_config_invalid");
  expect((error as Error).message).not.toContain(SYNTHETIC_PASSWORD);
}

describe("resolveReviewMailConfig", () => {
  it("resolves the complete configuration and reads the password from its file", async () => {
    const config = await resolveReviewMailConfig(completeEnvironment(), readSecret);

    expect(config).toEqual({
      host: "smtp.example.test",
      port: 587,
      security: "starttls",
      user: "form-user",
      password: SYNTHETIC_PASSWORD,
      mailFrom: "formulario@example.test",
      mailTo: "contacto@example.test",
    });
  });

  it.each([
    "DS_REQUEST_SMTP_HOST",
    "DS_REQUEST_SMTP_PORT",
    "DS_REQUEST_SMTP_SECURITY",
    "DS_REQUEST_SMTP_USER",
    "DS_REQUEST_SMTP_PASSWORD_FILE",
    "DS_REQUEST_MAIL_FROM",
    "DS_REQUEST_MAIL_TO",
  ])("names only the variable %s when it is missing", async (variable) => {
    const environment = completeEnvironment();
    delete environment[variable];
    await expectConfigError(environment, variable);
  });

  it("refuses an empty variable instead of using a default", async () => {
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_SMTP_HOST: "" },
      "DS_REQUEST_SMTP_HOST",
    );
  });

  it("accepts only the two TLS modes; anything else stops startup", async () => {
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_SMTP_SECURITY: "none" },
      "DS_REQUEST_SMTP_SECURITY",
    );
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_SMTP_SECURITY: "plain" },
      "DS_REQUEST_SMTP_SECURITY",
    );
  });

  it("pairs starttls with port 587 and implicit_tls with port 465", async () => {
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_SMTP_PORT: "465" },
      "DS_REQUEST_SMTP_PORT",
    );
    await expectConfigError(
      {
        ...completeEnvironment(),
        DS_REQUEST_SMTP_SECURITY: "implicit_tls",
        DS_REQUEST_SMTP_PORT: "587",
      },
      "DS_REQUEST_SMTP_PORT",
    );
    const implicit = await resolveReviewMailConfig(
      {
        ...completeEnvironment(),
        DS_REQUEST_SMTP_SECURITY: "implicit_tls",
        DS_REQUEST_SMTP_PORT: "465",
      },
      readSecret,
    );
    expect(implicit.port).toBe(465);
  });

  it("rejects a password placed in a variable; the password only comes from a file", async () => {
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_SMTP_PASSWORD: SYNTHETIC_PASSWORD },
      "DS_REQUEST_SMTP_PASSWORD",
    );
  });

  it("rejects an address with CR, LF or NUL before any connection can use it", async () => {
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_MAIL_TO: "contacto@example.test\r\nBcc: x@example.test" },
      "DS_REQUEST_MAIL_TO",
    );
    await expectConfigError(
      { ...completeEnvironment(), DS_REQUEST_MAIL_FROM: "formulario@example.test\u0000" },
      "DS_REQUEST_MAIL_FROM",
    );
  });

  it("names the password-file variable when the file cannot be read, without the path", async () => {
    await expectConfigError(completeEnvironment(), "DS_REQUEST_SMTP_PASSWORD_FILE", async () => {
      throw new Error("ENOENT: /run/test-secrets/form-smtp-password");
    });
  });

  it("names the password-file variable when the secret is empty", async () => {
    await expectConfigError(completeEnvironment(), "DS_REQUEST_SMTP_PASSWORD_FILE", async () => "\n");
  });
});

describe("readReviewMailPasswordFile", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "form-secret-"));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("reads a file that only its owner can access", async () => {
    const path = join(directory, "password");
    await writeFile(path, `${SYNTHETIC_PASSWORD}\n`);
    await chmod(path, 0o600);
    expect(await readReviewMailPasswordFile(path)).toBe(SYNTHETIC_PASSWORD);
  });

  it("refuses a file readable by group or others", async () => {
    const path = join(directory, "password");
    await writeFile(path, `${SYNTHETIC_PASSWORD}\n`);
    await chmod(path, 0o644);
    await expect(readReviewMailPasswordFile(path)).rejects.toThrow(
      "review_mail_password_file_permissions",
    );
  });
});
