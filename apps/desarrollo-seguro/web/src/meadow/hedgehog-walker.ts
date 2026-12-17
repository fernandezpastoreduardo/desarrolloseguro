// Paseo del erizo como función pura: posición, dirección, pausas de olfateo y giros en los bordes.
// Reproduce el "Paseo" de la lámina v3 (agentic-guidelines/desarrollo-seguro/references/hierba-erizo-v3.html).
import type { RandomSource } from "./seeded-random.js";

export const HEDGEHOG_SPEED = 46; // px por segundo
export const HEDGEHOG_LEFT_LIMIT = -90; // la silueta sale por completo por la izquierda
export const HEDGEHOG_RIGHT_MARGIN = 10; // px más allá del borde derecho antes de girar
export const EDGE_PAUSE_SECONDS = 0.6;
export const REDUCED_MOTION_POSITION_RATIO = 0.72;
export const MAX_FRAME_SECONDS = 0.1; // evita saltos si la pestaña estuvo en segundo plano

export type HedgehogDirection = 1 | -1;

export interface HedgehogWalkState {
  readonly x: number;
  readonly direction: HedgehogDirection;
  readonly pauseLeft: number; // segundos de pausa restantes; 0 si camina
  readonly nextPause: number; // segundos de marcha hasta la siguiente pausa de olfateo
  readonly walking: boolean;
}

export function createWalkState(random: RandomSource): HedgehogWalkState {
  return {
    x: HEDGEHOG_LEFT_LIMIT,
    direction: 1,
    pauseLeft: 0,
    nextPause: 4 + random() * 6,
    walking: false,
  };
}

// Movimiento reducido: el erizo queda quieto, mirando a la izquierda, al 72 % de la ventana.
export function createReducedMotionState(viewportWidth: number): HedgehogWalkState {
  return {
    x: Math.round(viewportWidth * REDUCED_MOTION_POSITION_RATIO),
    direction: -1,
    pauseLeft: 0,
    nextPause: 0,
    walking: false,
  };
}

export function stepWalkState(
  state: HedgehogWalkState,
  deltaSeconds: number,
  viewportWidth: number,
  random: RandomSource,
): HedgehogWalkState {
  const dt = Math.min(Math.max(deltaSeconds, 0), MAX_FRAME_SECONDS);
  if (state.pauseLeft > 0) {
    return { ...state, pauseLeft: state.pauseLeft - dt, walking: false };
  }
  let { pauseLeft, nextPause } = state;
  const x = state.x + state.direction * HEDGEHOG_SPEED * dt;
  nextPause -= dt;
  if (nextPause <= 0) {
    pauseLeft = 1.2 + random() * 1.8;
    nextPause = 6 + random() * 8;
  }
  const maxX = viewportWidth + HEDGEHOG_RIGHT_MARGIN;
  if (state.direction > 0 && x > maxX) {
    return { x, direction: -1, pauseLeft: EDGE_PAUSE_SECONDS, nextPause, walking: true };
  }
  if (state.direction < 0 && x < HEDGEHOG_LEFT_LIMIT) {
    return { x, direction: 1, pauseLeft: EDGE_PAUSE_SECONDS, nextPause, walking: true };
  }
  return { x, direction: state.direction, pauseLeft, nextPause, walking: true };
}
