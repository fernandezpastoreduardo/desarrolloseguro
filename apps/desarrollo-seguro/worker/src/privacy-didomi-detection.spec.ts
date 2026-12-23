import { describe, expect, it } from "vitest";
import { detectDidomi } from "./privacy-didomi-detection.js";

describe("detectDidomi", () => {
  it("detecta Didomi con dos tipos de señal distintos", () => {
    const result = detectDidomi([
      { kind: "sdk_global" },
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token" },
    ]);
    expect(result.status).toBe("detected");
    expect(result.distinctSignalKinds).toEqual(["sdk_global", "cookie_created_after_init"]);
  });

  it("una señal aislada es indeterminada aunque se repita", () => {
    const result = detectDidomi([{ kind: "sdk_event" }, { kind: "sdk_event" }, { kind: "sdk_event" }]);
    expect(result.status).toBe("indeterminate");
    expect(result.distinctSignalKinds).toEqual(["sdk_event"]);
  });

  it("sin señales no hay detección", () => {
    expect(detectDidomi([]).status).toBe("not_detected");
  });

  it("una cookie creada antes de inicializar el SDK no cuenta", () => {
    const result = detectDidomi([
      { kind: "cookie_created_after_init", afterSdkInit: false, cookieName: "didomi_token" },
      { kind: "config_object" },
    ]);
    expect(result.status).toBe("indeterminate");
  });

  it("una cookie sin marca de orden no cuenta", () => {
    expect(detectDidomi([{ kind: "cookie_created_after_init", cookieName: "didomi_token" }]).status).toBe(
      "not_detected",
    );
  });

  it("dos señales de cookie tras init no son dos tipos distintos", () => {
    const result = detectDidomi([
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "didomi_token" },
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName: "euconsent-v2" },
    ]);
    expect(result.status).toBe("indeterminate");
  });

  it("config_object combinado con sdk_event produce detección", () => {
    expect(detectDidomi([{ kind: "config_object" }, { kind: "sdk_event" }]).status).toBe("detected");
  });

  it.each(["didomi_token", "didomi_dcs", "euconsent-v2"])("la cookie del catálogo %s cuenta como señal", (cookieName) => {
    const result = detectDidomi([
      { kind: "sdk_global" },
      { kind: "cookie_created_after_init", afterSdkInit: true, cookieName },
    ]);
    expect(result.status).toBe("detected");
  });

  it.each(["didomi_token2", "Didomi_Token", "euconsent-v3", "didomi_dcsx", "_ga", ""])(
    "un nombre de cookie cercano o ajeno (%s) no cuenta como señal",
    (cookieName) => {
      const result = detectDidomi([
        { kind: "sdk_global" },
        { kind: "cookie_created_after_init", afterSdkInit: true, cookieName },
      ]);
      expect(result.status).toBe("indeterminate");
      expect(result.distinctSignalKinds).toEqual(["sdk_global"]);
    },
  );

  it("una cookie tras init sin nombre no cuenta", () => {
    expect(detectDidomi([{ kind: "cookie_created_after_init", afterSdkInit: true }]).status).toBe("not_detected");
  });

  it("señales de sesiones distintas no se combinan y quedan indeterminadas", () => {
    const result = detectDidomi([
      { kind: "sdk_global", sessionId: "s1" },
      { kind: "sdk_event", sessionId: "s2" },
    ]);
    expect(result).toEqual({ status: "indeterminate", distinctSignalKinds: [], reason: "mixed_sessions" });
  });

  it("señales de una misma sesión sí se combinan", () => {
    const result = detectDidomi([
      { kind: "sdk_global", sessionId: "s1" },
      { kind: "sdk_event", sessionId: "s1" },
    ]);
    expect(result.status).toBe("detected");
  });
});
