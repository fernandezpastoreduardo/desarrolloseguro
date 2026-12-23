import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LUNA_VISION_BRIEF_DISCLAIMER,
  LUNA_VISION_HEADING,
  LUNA_VISION_METHOD_LABEL,
  lunaVisionMethodLine,
} from "./luna-vision-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; las guías están en la raíz del repositorio.
const read = (name: string): string =>
  readFileSync(resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro", name), "utf8");

describe("textos del reconocimiento visual de Luna", () => {
  it("la línea de método sigue la plantilla literal de la spec", () => {
    expect(read("public-audit-v2-luna-vision.md")).toContain("«reconocimiento visual asistido por IA, criterios vN»");
    expect(lunaVisionMethodLine("vN")).toBe("reconocimiento visual asistido por IA, criterios vN");
  });

  it("los textos de LV6 y el descargo breve son los literales del dictamen n.º 19", () => {
    expect(LUNA_VISION_HEADING).toBe("Reconocimiento visual asistido por IA");
    expect(LUNA_VISION_METHOD_LABEL).toBe("Método:");
    expect(LUNA_VISION_BRIEF_DISCLAIMER).toBe(
      "El reconocimiento visual asistido por inteligencia artificial es una técnica complementaria de observación. La ausencia de detección de un elemento no acredita por sí sola su inexistencia.");
  });

  it("no publica la nota del Reglamento de IA con la fecha pendiente de aclarar", () => {
    expect(LUNA_VISION_BRIEF_DISCLAIMER).not.toContain("27.07.2026");
  });
});
