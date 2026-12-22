import { describe, expect, it } from "vitest";
import { REPORT_STATE_COPY } from "./report-state-copy.js";
import { PERFORMANCE_COPY, PERFORMANCE_APPROVED_COPY, PERFORMANCE_TECHNICAL_COPY } from "./performance-copy.js";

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

  it("los textos B1-B11 son los literales del dictamen n.º 18, más el texto global y «Sin dato»", () => {
    expect(Object.keys(PERFORMANCE_APPROVED_COPY)).toHaveLength(14);
    expect(PERFORMANCE_APPROVED_COPY).toMatchObject({
      globalNote: "Mediciones realizadas en condiciones de prueba. Los resultados pueden variar según el dispositivo, la conexión y el contenido servido por la página.",
      throttlingMobile: "Perfil móvil con condiciones simuladas de conexión y procesamiento.",
      throttlingDesktop: "Sin limitaciones adicionales de conexión ni de procesamiento aplicadas por la prueba.",
      causeBudget: "No se obtuvo una medición completa dentro del tiempo previsto para esta etapa.",
      causeFailed: "No se pudo completar la medición en esta ocasión.",
      ttfb: "Tiempo hasta recibir el primer byte (TTFB)",
      scoreLabel: "Puntuación técnica de rendimiento del perfil (0–100)",
      scoreNote: "Esta puntuación corresponde a la medición técnica de rendimiento del perfil y no equivale a la Evaluación global de DesarrolloSeguro.",
      comparisonTitle: "Móvil y escritorio, lado a lado",
      technicalSummary: "Detalle técnico: mediciones de rendimiento",
      rawValuesTitle: "Valores numéricos por perfil",
      unitsNote: "Tiempos en milisegundos (ms), CLS sin unidad, datos transferidos en bytes y puntuación en una escala de 0 a 100. Cuando un valor no está disponible, se indica como Sin dato.",
      scaleNote: "Las barras solo permiten comparar móvil y escritorio dentro de una misma medición. No son comparables entre mediciones diferentes.",
      noData: "Sin dato",
    });
    for (const text of Object.values(PERFORMANCE_APPROVED_COPY)) expect(text.trim()).not.toBe("");
  });

  it("ningún texto nombra campos del contrato", () => {
    const all = [...Object.values(PERFORMANCE_APPROVED_COPY), ...Object.values(PERFORMANCE_TECHNICAL_COPY)].join(" ");
    expect(all).not.toMatch(/transferBytes|fcpMs|lcpMs|tbtMs|ttfbMs|scoringVersion|observedAt|evidenceRef|\bnull\b|\bscore\b/u);
  });

  it("ningún texto usa vocabulario valorativo ni jurídico prohibido", () => {
    const all = [...Object.values(PERFORMANCE_APPROVED_COPY), PERFORMANCE_COPY.meaning, PERFORMANCE_COPY.title].join(" ");
    expect(all).not.toMatch(/cumple|incumpl|infracci|riesgo|sanci|bueno|malo|rápid|lent[ao] (?!simulada)/iu);
  });
});
