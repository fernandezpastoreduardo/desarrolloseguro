import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { applyHedgehogPose } from "./hedgehog-pose.js";
import { createReducedMotionState, createWalkState, stepWalkState, type HedgehogWalkState } from "./hedgehog-walker.js";

export interface HedgehogWalkOptions {
  readonly started: boolean;
  readonly reducedMotion: boolean;
  readonly viewportWidth: number;
}

// Paseo con requestAnimationFrame escrito directamente sobre el elemento del erizo.
// Con movimiento reducido no hay bucle: la pose queda fija. Un cambio de ancho reinicia el bucle
// sin perder la posición, porque el estado vive en una referencia.
export function useHedgehogWalk(hogRef: RefObject<HTMLDivElement | null>, options: HedgehogWalkOptions): void {
  const { started, reducedMotion, viewportWidth } = options;
  const [initial] = useState<HedgehogWalkState>(() => createWalkState(Math.random));
  const stateRef = useRef<HedgehogWalkState>(initial);
  useLayoutEffect(() => {
    const hog = hogRef.current;
    if (!hog) return undefined;
    if (reducedMotion) {
      stateRef.current = createReducedMotionState(viewportWidth);
      applyHedgehogPose(hog, stateRef.current);
      return undefined;
    }
    applyHedgehogPose(hog, stateRef.current);
    if (!started) return undefined;
    let frame = 0;
    let previous: number | null = null;
    const tick = (now: number) => {
      const delta = previous === null ? 0 : (now - previous) / 1000;
      previous = now;
      stateRef.current = stepWalkState(stateRef.current, delta, viewportWidth, Math.random);
      applyHedgehogPose(hog, stateRef.current);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [hogRef, started, reducedMotion, viewportWidth]);
}
