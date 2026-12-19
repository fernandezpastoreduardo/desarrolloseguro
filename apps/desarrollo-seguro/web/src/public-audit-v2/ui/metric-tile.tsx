import "./metric-tile.scss";

interface MetricTileBase {
  /** Qué se cuenta o se mide, en lenguaje llano. */
  readonly label: string;
  readonly role?: "listitem";
}

export type MetricTileProps =
  | (MetricTileBase & {
      readonly state: "measured";
      /** Cifra ya formateada («7», «2,1»). */
      readonly value: string;
      readonly unit?: string;
      /** `fail` solo para el recuento de una infracción acreditada. */
      readonly tone?: "default" | "fail";
    })
  | (MetricTileBase & { readonly state: "not-measured"; readonly value?: never; readonly unit?: never; readonly tone?: never });

/**
 * Ficha de una cifra. Solo un resultado «Medido» muestra cifra; si no se midió, la ficha enseña «—» y lo dice en
 * texto («no medido») para que nunca parezca un cero ni un dato favorable.
 */
export function MetricTile(props: MetricTileProps) {
  const measured = props.state === "measured";
  const tone = props.state === "measured" ? (props.tone ?? "default") : "default";
  const classes = ["ds-metric-tile", measured ? null : "ds-metric-tile--not-measured", tone === "fail" ? "ds-metric-tile--fail" : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes} role={props.role} data-state={props.state}>
      <div className="ds-metric-tile__figure" aria-hidden={measured ? undefined : "true"}>
        {props.state === "measured" ? (
          <>
            <span className="ds-metric-tile__value">{props.value}</span>
            {props.unit ? <span className="ds-metric-tile__unit">{props.unit}</span> : null}
          </>
        ) : (
          <span className="ds-metric-tile__value">—</span>
        )}
      </div>
      <div className="ds-metric-tile__label">
        {props.label}
        {measured ? null : <span>: no medido</span>}
      </div>
    </div>
  );
}
