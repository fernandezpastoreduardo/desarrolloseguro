import { useMemo } from "react";
import { BACK_GRASS_OPTIONS, FRONT_GRASS_OPTIONS, createGrassLayer, grassWidthForViewport } from "./grass-generator.js";
import { MeadowGrassLayer } from "./meadow-grass-layer.js";
import { usePrefersReducedMotion } from "./reduced-motion.js";
import { useDeferredStart } from "./use-deferred-start.js";
import { useDebouncedViewportWidth } from "./use-debounced-viewport-width.js";
import { WalkingHedgehog } from "./walking-hedgehog.js";
import "./meadow.scss";

// Capa decorativa fija en el borde inferior (agentic-guidelines/desarrollo-seguro/meadow-hedgehog.md).
// Se monta una sola vez desde DevelopmentSecurityApp, así aparece en /app/ y en /app/v2/.
// La animación arranca después de la carga; con movimiento reducido no arranca nunca.
export function Meadow() {
  const viewportWidth = useDebouncedViewportWidth();
  const reducedMotion = usePrefersReducedMotion();
  const started = useDeferredStart();
  const animated = started && !reducedMotion;
  const width = grassWidthForViewport(viewportWidth);
  const back = useMemo(() => createGrassLayer({ ...BACK_GRASS_OPTIONS, width }), [width]);
  const front = useMemo(() => createGrassLayer({ ...FRONT_GRASS_OPTIONS, width }), [width]);
  return (
    <div className={animated ? "meadow is-animated" : "meadow"} aria-hidden="true">
      <MeadowGrassLayer variant="back" model={back} />
      <WalkingHedgehog started={started} reducedMotion={reducedMotion} viewportWidth={viewportWidth} />
      <MeadowGrassLayer variant="front" model={front} />
    </div>
  );
}
