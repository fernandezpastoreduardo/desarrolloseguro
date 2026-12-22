import { describe, expect, it } from "vitest";
import { REPORT_STATE_COPY } from "./report-state-copy.js";
import { PERFORMANCE_COPY, PERFORMANCE_PENDING_COPY } from "./performance-copy.js";

// Este paquete no declara tipos de Node: se tipa a mano lo mínimo de node:fs. Vitest se ejecuta desde apps/desarrollo-seguro/web.
interface NodeFs {
  readFileSync(path: string, encoding: "utf8"): string;
}
const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as NodeFs;
const LAMINA = fs.readFileSync("../../../agentic-guidelines/desarrollo-seguro/references/vista-informe-v2-v1.html", "utf8");
const BLOCK_100 = LAMINA.slice(LAMINA.indexOf("<!-- Bloque 100"), LAMINA.indexOf("</section>", LAMINA.indexOf("<!-- Bloque 100")));

describe("copy del bloque de rendimiento", () => {
  it("el título, la frase «Qué significa» y los nombres de perfil son los de la lámina UI-0 aprobada (bloque 100)", () => {
    expect(BLOCK_100).toContain(`<h2 id="b100">${PERFORMANCE_COPY.title}</h2>`);
    expect(BLOCK_100).toContain(`<b>Qué significa.</b> ${PERFORMANCE_COPY.meaning}</p>`);
    expect(BLOCK_100).toContain(`</svg>${PERFORMANCE_COPY.profiles.mobile}</h3>`);
    expect(BLOCK_100).toContain(`</svg>${PERFORMANCE_COPY.profiles.desktop}</h3>`);
  });

  it("los nombres de FCP, LCP, CLS, TBT y peso transferido son los de la lámina UI-0 aprobada", () => {
    for (const label of [
      PERFORMANCE_COPY.metrics.fcpMs,
      PERFORMANCE_COPY.metrics.lcpMs,
      PERFORMANCE_COPY.metrics.cls,
      PERFORMANCE_COPY.metrics.tbtMs,
      PERFORMANCE_COPY.metrics.transferBytes,
    ]) {
      expect(BLOCK_100).toContain(`<div class="lab">${label}`);
    }
  });

  it("los estados del bloque son los literales de la spec §4.4 (incluido «Incompleto»)", () => {
    expect(REPORT_STATE_COPY.measured.label).toBe("Medido");
    expect(REPORT_STATE_COPY["not-measured"].label).toBe("No medido");
    expect(REPORT_STATE_COPY.incomplete.label).toBe("Incompleto");
  });

  it("los ocho textos de la Consulta 13 B siguen pendientes de aprobación: el objeto existe y tiene exactamente ocho textos", () => {
    expect(Object.keys(PERFORMANCE_PENDING_COPY)).toHaveLength(8);
    for (const text of Object.values(PERFORMANCE_PENDING_COPY)) expect(text.trim()).not.toBe("");
  });

  it("ningún texto usa vocabulario valorativo ni jurídico prohibido", () => {
    const all = [...Object.values(PERFORMANCE_PENDING_COPY), PERFORMANCE_COPY.meaning, PERFORMANCE_COPY.title].join(" ");
    expect(all).not.toMatch(/cumple|incumpl|infracci|riesgo|sanci|bueno|malo|rápid|lent[ao] (?!simulada)/iu);
  });
});
