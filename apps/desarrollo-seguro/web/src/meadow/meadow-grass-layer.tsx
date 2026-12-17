import type { GrassLayerModel } from "./grass-generator.js";

export interface MeadowGrassLayerProps {
  readonly variant: "back" | "front";
  readonly model: GrassLayerModel;
}

// Una capa de hierba: los grupos con brisa llevan la clase .sway (solo la capa trasera).
export function MeadowGrassLayer({ variant, model }: MeadowGrassLayerProps) {
  return (
    <svg
      className={`grass grass--${variant}`}
      viewBox={model.viewBox}
      preserveAspectRatio="none"
      focusable="false"
    >
      {model.groups.map((group, index) => (
        <g key={index} className={group.sway ? "sway" : undefined}>
          {group.blades.map((blade, bladeIndex) => (
            <path key={bladeIndex} d={blade} />
          ))}
        </g>
      ))}
      <rect x={0} y={model.base.y} width={model.base.width} height={model.base.height} />
    </svg>
  );
}
