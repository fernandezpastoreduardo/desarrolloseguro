import { describe, expect, it } from "vitest";
import {
  BACK_GRASS_OPTIONS,
  FRONT_GRASS_OPTIONS,
  MEADOW_HEIGHT,
  SWAY_GROUP_SIZE,
  createGrassLayer,
  grassWidthForViewport,
} from "./grass-generator.js";
import { createSeededRandom } from "./seeded-random.js";

describe("seeded random", () => {
  it("repeats the same sequence for the same seed and differs between seeds", () => {
    const first = createSeededRandom(7);
    const second = createSeededRandom(7);
    const other = createSeededRandom(31);
    const sequence = Array.from({ length: 5 }, () => first());
    expect(Array.from({ length: 5 }, () => second())).toEqual(sequence);
    expect(sequence.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(other()).not.toBe(sequence[0]);
  });
});

describe("grass generator", () => {
  it("is deterministic for a given width and seed", () => {
    const first = createGrassLayer({ ...BACK_GRASS_OPTIONS, width: 800 });
    const second = createGrassLayer({ ...BACK_GRASS_OPTIONS, width: 800 });
    expect(second).toEqual(first);
  });

  it("keeps the back and front layers different", () => {
    const back = createGrassLayer({ ...BACK_GRASS_OPTIONS, width: 800 });
    const front = createGrassLayer({ ...FRONT_GRASS_OPTIONS, width: 800 });
    expect(front.groups.flatMap((group) => group.blades)).not.toEqual(back.groups.flatMap((group) => group.blades));
  });

  it("groups only the back layer into sway groups of fourteen blades", () => {
    const back = createGrassLayer({ ...BACK_GRASS_OPTIONS, width: 800 });
    const front = createGrassLayer({ ...FRONT_GRASS_OPTIONS, width: 800 });
    expect(back.groups.every((group) => group.sway)).toBe(true);
    expect(back.groups.slice(0, -1).every((group) => group.blades.length === SWAY_GROUP_SIZE)).toBe(true);
    expect(front.groups.every((group) => !group.sway)).toBe(true);
  });

  it("covers the viewport with the lámina geometry and a base strip", () => {
    const layer = createGrassLayer({ ...FRONT_GRASS_OPTIONS, width: 500 });
    expect(layer.viewBox).toBe(`0 0 500 ${MEADOW_HEIGHT}`);
    expect(layer.base).toEqual({ y: MEADOW_HEIGHT - FRONT_GRASS_OPTIONS.baseHeight, height: FRONT_GRASS_OPTIONS.baseHeight, width: 500 });
    const blades = layer.groups.flatMap((group) => group.blades);
    expect(blades.length).toBeGreaterThan(50);
    expect(blades[0]).toMatch(/^M-?\d+(\.\d+)?,64 Q/u);
  });

  it("uses at least 320 px of width", () => {
    expect(grassWidthForViewport(200)).toBe(320);
    expect(grassWidthForViewport(1280)).toBe(1280);
  });
});
