import { useRef } from "react";
import { MeadowHedgehog } from "./meadow-hedgehog.js";
import { useHedgehogWalk } from "./use-hedgehog-walk.js";

export interface WalkingHedgehogProps {
  readonly started: boolean;
  readonly reducedMotion: boolean;
  readonly viewportWidth: number;
}

// Contenedor: conecta el paseo con el SVG. Con movimiento reducido la pose queda fija al 72 % de la ventana.
export function WalkingHedgehog({ started, reducedMotion, viewportWidth }: WalkingHedgehogProps) {
  const hogRef = useRef<HTMLDivElement>(null);
  useHedgehogWalk(hogRef, { started, reducedMotion, viewportWidth });
  return <MeadowHedgehog hogRef={hogRef} />;
}
