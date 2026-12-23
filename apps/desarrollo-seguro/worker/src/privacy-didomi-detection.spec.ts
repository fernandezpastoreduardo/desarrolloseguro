import { describe, expect, it } from "vitest";
import { detectDidomi } from "./privacy-didomi-detection.js";

describe("detectDidomi", () => {
  it("detecta Didomi con dos tipos de señal distintos", () => {
    const result = detectDidomi([
      { kind: "sdk_global" },
      { kind: "cookie_created_after_init", afterSdkInit: true },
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
      { kind: "cookie_created_after_init", afterSdkInit: false },
      { kind: "config_object" },
    ]);
    expect(result.status).toBe("indeterminate");
  });

  it("una cookie sin marca de orden no cuenta", () => {
    expect(detectDidomi([{ kind: "cookie_created_after_init" }]).status).toBe("not_detected");
  });

  it("dos señales de cookie tras init no son dos tipos distintos", () => {
    const result = detectDidomi([
      { kind: "cookie_created_after_init", afterSdkInit: true },
      { kind: "cookie_created_after_init", afterSdkInit: true },
    ]);
    expect(result.status).toBe("indeterminate");
  });

  it("config_object combinado con sdk_event produce detección", () => {
    expect(detectDidomi([{ kind: "config_object" }, { kind: "sdk_event" }]).status).toBe("detected");
  });
});
