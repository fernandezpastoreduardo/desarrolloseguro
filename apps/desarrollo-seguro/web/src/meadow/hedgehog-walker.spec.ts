import { describe, expect, it } from "vitest";
import {
  EDGE_PAUSE_SECONDS,
  HEDGEHOG_LEFT_LIMIT,
  HEDGEHOG_SPEED,
  createReducedMotionState,
  createWalkState,
  stepWalkState,
  type HedgehogWalkState,
} from "./hedgehog-walker.js";

const FRAME = 1 / 60;
const fixedRandom = (value: number) => () => value;

function walkFor(state: HedgehogWalkState, seconds: number, viewportWidth: number, random: () => number) {
  let current = state;
  const trace: HedgehogWalkState[] = [];
  for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) {
    current = stepWalkState(current, FRAME, viewportWidth, random);
    trace.push(current);
  }
  return trace;
}

describe("hedgehog walker", () => {
  it("starts off screen to the left, walking right, with a sniff pause scheduled between 4 and 10 seconds", () => {
    const state = createWalkState(fixedRandom(0));
    expect(state).toEqual({ x: HEDGEHOG_LEFT_LIMIT, direction: 1, pauseLeft: 0, nextPause: 4, walking: false });
    expect(createWalkState(fixedRandom(0.999)).nextPause).toBeCloseTo(4 + 0.999 * 6, 5);
  });

  it("moves at 46 px per second while walking", () => {
    const next = stepWalkState(createWalkState(fixedRandom(0)), 0.05, 1000, fixedRandom(0));
    expect(next.x).toBeCloseTo(HEDGEHOG_LEFT_LIMIT + HEDGEHOG_SPEED * 0.05, 5);
    expect(next.walking).toBe(true);
  });

  it("caps the frame time so a background tab does not jump", () => {
    const next = stepWalkState(createWalkState(fixedRandom(0)), 5, 1000, fixedRandom(0));
    expect(next.x).toBeCloseTo(HEDGEHOG_LEFT_LIMIT + HEDGEHOG_SPEED * 0.1, 5);
  });

  it("turns at the right edge, facing left, after the viewport plus the margin", () => {
    const nearEdge: HedgehogWalkState = { x: 1008, direction: 1, pauseLeft: 0, nextPause: 5, walking: true };
    const turned = stepWalkState(nearEdge, 0.1, 1000, fixedRandom(0));
    expect(turned.direction).toBe(-1);
    expect(turned.pauseLeft).toBe(EDGE_PAUSE_SECONDS);
  });

  it("turns at the left edge, facing right, once it is fully off screen", () => {
    const nearLeft: HedgehogWalkState = { x: HEDGEHOG_LEFT_LIMIT + 0.5, direction: -1, pauseLeft: 0, nextPause: 5, walking: true };
    const turned = stepWalkState(nearLeft, 0.1, 1000, fixedRandom(0));
    expect(turned.direction).toBe(1);
    expect(turned.pauseLeft).toBe(EDGE_PAUSE_SECONDS);
  });

  it("stays still during a pause and resumes when the pause ends", () => {
    const paused: HedgehogWalkState = { x: 300, direction: 1, pauseLeft: 0.2, nextPause: 3, walking: false };
    const during = stepWalkState(paused, 0.1, 1000, fixedRandom(0));
    expect(during).toMatchObject({ x: 300, walking: false, pauseLeft: expect.closeTo(0.1, 5) });
    const after = stepWalkState(during, 0.2, 1000, fixedRandom(0));
    expect(after.walking).toBe(false);
    expect(after.pauseLeft).toBeLessThanOrEqual(0);
    const moving = stepWalkState(after, 0.1, 1000, fixedRandom(0));
    expect(moving.walking).toBe(true);
    expect(moving.x).toBeGreaterThan(300);
  });

  it("starts a sniff pause of 1.2 to 3 seconds when the walking timer runs out, then schedules the next one 6 to 14 seconds later", () => {
    const due: HedgehogWalkState = { x: 300, direction: 1, pauseLeft: 0, nextPause: 0.01, walking: true };
    const minimum = stepWalkState(due, 0.1, 1000, fixedRandom(0));
    expect(minimum.pauseLeft).toBeCloseTo(1.2, 5);
    expect(minimum.nextPause).toBeCloseTo(6, 5);
    const maximum = stepWalkState(due, 0.1, 1000, fixedRandom(0.999));
    expect(maximum.pauseLeft).toBeCloseTo(1.2 + 0.999 * 1.8, 5);
    expect(maximum.nextPause).toBeCloseTo(6 + 0.999 * 8, 5);
  });

  it("keeps the hedgehog inside the allowed band over a long walk", () => {
    const trace = walkFor(createWalkState(fixedRandom(0.5)), 120, 800, fixedRandom(0.5));
    const xs = trace.map((state) => state.x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(HEDGEHOG_LEFT_LIMIT - HEDGEHOG_SPEED * 0.1);
    expect(Math.max(...xs)).toBeLessThanOrEqual(800 + 10 + HEDGEHOG_SPEED * 0.1);
    expect(trace.some((state) => state.direction === -1)).toBe(true);
    expect(trace.some((state) => !state.walking)).toBe(true);
  });

  it("reduced motion places the hedgehog still at 72 % of the viewport, facing left", () => {
    expect(createReducedMotionState(1000)).toEqual({ x: 720, direction: -1, pauseLeft: 0, nextPause: 0, walking: false });
  });
});
