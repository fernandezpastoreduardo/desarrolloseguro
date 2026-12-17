// Silueta del erizo (SVG). La geometría viene de hedgehog-geometry.ts, copiada de la lámina v3.
// La pose (posición, sentido y paso) la escribe useHedgehogWalk sobre el elemento referenciado.
import type { RefObject } from "react";
import {
  HEDGEHOG_CLIPS,
  HEDGEHOG_REAR_FOOT_OFFSET,
  HEDGEHOG_RUMP_PATH,
  HEDGEHOG_SHAPE_PATH,
  HEDGEHOG_SPINE_STRETCH,
  HEDGEHOG_VIEW_BOX,
} from "./hedgehog-geometry.js";

export interface MeadowHedgehogProps {
  readonly hogRef: RefObject<HTMLDivElement | null>;
}

export function MeadowHedgehog({ hogRef }: MeadowHedgehogProps) {
  return (
    <div className="hog" ref={hogRef}>
      <div className="hog-face">
        <svg className="hog-svg" viewBox={HEDGEHOG_VIEW_BOX} aria-hidden="true" focusable="false">
          <defs>
            <path id="hog-shape" d={HEDGEHOG_SHAPE_PATH} />
            <clipPath id="hog-clip-head">
              <rect {...HEDGEHOG_CLIPS.head} />
            </clipPath>
            <clipPath id="hog-clip-spines">
              <rect {...HEDGEHOG_CLIPS.spines} />
            </clipPath>
            <clipPath id="hog-clip-foot-a">
              <rect {...HEDGEHOG_CLIPS.footA} />
            </clipPath>
            <clipPath id="hog-clip-foot-b">
              <rect {...HEDGEHOG_CLIPS.footB} />
            </clipPath>
          </defs>
          <g className="hog-body">
            <use href="#hog-shape" clipPath="url(#hog-clip-spines)" transform={HEDGEHOG_SPINE_STRETCH} />
            <path d={HEDGEHOG_RUMP_PATH} />
            <use href="#hog-shape" clipPath="url(#hog-clip-head)" />
          </g>
          <g className="hog-foot hog-foot--a">
            <use href="#hog-shape" clipPath="url(#hog-clip-foot-a)" />
          </g>
          <g className="hog-foot hog-foot--b">
            <use href="#hog-shape" clipPath="url(#hog-clip-foot-b)" />
          </g>
          <g className="hog-foot hog-foot--b">
            <use href="#hog-shape" clipPath="url(#hog-clip-foot-a)" transform={HEDGEHOG_REAR_FOOT_OFFSET} />
          </g>
          <g className="hog-foot hog-foot--a">
            <use href="#hog-shape" clipPath="url(#hog-clip-foot-b)" transform={HEDGEHOG_REAR_FOOT_OFFSET} />
          </g>
        </svg>
      </div>
    </div>
  );
}
