// Generación de la hierba como datos de trazado (sin DOM). Algoritmo y orden de llamadas al
// generador idénticos a la lámina v3 (agentic-guidelines/desarrollo-seguro/references/hierba-erizo-v3.html),
// de modo que la misma semilla reproduce la misma silueta.
import { createSeededRandom, type RandomSource } from "./seeded-random.js";

export const MEADOW_HEIGHT = 64;
// Cada grupo de brisa agrupa este número de matas consecutivas.
export const SWAY_GROUP_SIZE = 14;

export interface GrassLayerOptions {
  readonly width: number;
  readonly seed: number;
  readonly minHeight: number;
  readonly maxHeight: number;
  readonly baseHeight: number;
  readonly sway: boolean;
}

export interface GrassGroup {
  readonly sway: boolean;
  readonly blades: readonly string[];
}

export interface GrassLayerModel {
  readonly viewBox: string;
  readonly groups: readonly GrassGroup[];
  readonly base: { readonly y: number; readonly height: number; readonly width: number };
}

export const BACK_GRASS_OPTIONS = { seed: 7, minHeight: 16, maxHeight: 40, baseHeight: 6, sway: true } as const;
export const FRONT_GRASS_OPTIONS = { seed: 31, minHeight: 6, maxHeight: 20, baseHeight: 3, sway: false } as const;

export function createGrassLayer(options: GrassLayerOptions): GrassLayerModel {
  const random = createSeededRandom(options.seed);
  const groups: GrassGroup[] = [];
  let currentBlades: string[] | null = null;
  let x = -6;
  let count = 0;
  while (x < options.width + 6) {
    if (options.sway && count % SWAY_GROUP_SIZE === 0) {
      currentBlades = [];
      groups.push({ sway: true, blades: currentBlades });
    }
    if (!currentBlades) {
      currentBlades = [];
      groups.push({ sway: false, blades: currentBlades });
    }
    const blade = nextBlade(random, x, options);
    currentBlades.push(blade.path);
    x += blade.advance;
    count++;
  }
  return {
    viewBox: `0 0 ${options.width} ${MEADOW_HEIGHT}`,
    groups,
    base: { y: MEADOW_HEIGHT - options.baseHeight, height: options.baseHeight, width: options.width },
  };
}

// Ancho visible del ancla: el ancho de la ventana, con un mínimo de 320 px como en la lámina.
export function grassWidthForViewport(innerWidth: number): number {
  return Math.max(innerWidth, 320);
}

function nextBlade(random: RandomSource, x: number, options: GrassLayerOptions) {
  const width = 3 + random() * 4;
  const tuft = random() < 0.12; // de vez en cuando, una mata más alta
  const height = options.minHeight + random() * (options.maxHeight - options.minHeight) + (tuft ? options.maxHeight * 0.45 : 0);
  const lean = (random() - 0.5) * (tuft ? 14 : 9);
  const advance = width * (0.45 + random() * 0.5);
  return { path: bladePath(x, width, height, lean), advance };
}

function bladePath(x: number, width: number, height: number, lean: number): string {
  const top = MEADOW_HEIGHT - height;
  return `M${x},${MEADOW_HEIGHT}` +
    ` Q${x + lean * 0.35},${MEADOW_HEIGHT - height * 0.55} ${x + width / 2 + lean},${top}` +
    ` Q${x + width + lean * 0.25},${MEADOW_HEIGHT - height * 0.5} ${x + width},${MEADOW_HEIGHT}Z`;
}
