import { describe, expect, it } from "vitest";
import { publicAuditV2BrowserArguments } from "./runtime-container-arguments.js";

const ENV = "DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED=true";

describe("sonda de aviso visible en el navegador que lanza el coordinador", () => {
  it("encendida, el contenedor del navegador recibe la bandera", () => {
    const args = publicAuditV2BrowserArguments("nombre", "red", "imagen", "http://proxy:3128", ["DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED"]);
    expect(args[args.indexOf(ENV) - 1]).toBe("--env");
    expect(args.indexOf(ENV)).toBeLessThan(args.indexOf("imagen"));
  });

  it("apagada o sin indicar, los argumentos no la llevan", () => {
    expect(publicAuditV2BrowserArguments("nombre", "red", "imagen", "http://proxy:3128")).not.toContain(ENV);
    expect(publicAuditV2BrowserArguments("nombre", "red", "imagen", "http://proxy:3128", ["DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED"])).not.toContain(ENV);
  });
});
