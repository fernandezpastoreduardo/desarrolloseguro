import { describe, expect, it } from "vitest";
import { HEDGEHOG_RUMP_PATH, HEDGEHOG_SHAPE_PATH, HEDGEHOG_VIEW_BOX } from "./hedgehog-geometry.js";
// La lámina aprobada es la fuente canónica. Se importa como texto (?raw) para no depender de Node en el paquete web.
import laminaSource from "../../../../../agentic-guidelines/desarrollo-seguro/references/hierba-erizo-v3.html?raw";
import meadowScriptSource from "../../../../../desarrollo-seguro/meadow.js?raw";

describe("hedgehog geometry parity with the approved lámina", () => {
  it("uses the same view box, silhouette and rump as hierba-erizo-v3.html", () => {
    expect(HEDGEHOG_VIEW_BOX).toBe(laminaSource.match(/viewBox="([^"]+)"/u)?.[1]);
    expect(HEDGEHOG_SHAPE_PATH).toBe(laminaSource.match(/<path id="hog-shape" d="([^"]+)"/u)?.[1]);
    expect(HEDGEHOG_RUMP_PATH).toBe(laminaSource.match(/<g class="hog-body">[\s\S]*?<path d="([^"]+)"\/>/u)?.[1]);
  });

  it("the static site script carries the same silhouette", () => {
    expect(meadowScriptSource).toContain(JSON.stringify(HEDGEHOG_SHAPE_PATH));
    expect(meadowScriptSource).toContain(JSON.stringify(HEDGEHOG_RUMP_PATH));
  });
});
