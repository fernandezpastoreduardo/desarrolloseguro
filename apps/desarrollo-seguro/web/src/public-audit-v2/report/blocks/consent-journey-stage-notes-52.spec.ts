import { describe, expect, it } from "vitest";
import { CONSENT_STAGE_NOTE_COPY as NOTES } from "../../copy/consent-stage-copy.js";

describe("claves reconocidas: literales del dictamen 52", () => {
  it("reCAPTCHA cita la documentación del proveedor", () => {
    expect(NOTES.recaptcha_exemption_undetermined).toBe("Se detectaron claves que atribuimos a reCAPTCHA, de Google, un servicio que, según la documentación del proveedor, se utiliza para prevenir abusos.");
  });
});
