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
      /** Palabras delante de la cifra que la matizan («al menos»). */
      readonly qualifier?: string;
      /** `fail` solo para el recuento de una infracción acreditada. */
      readonly tone?: "default" | "fail";
      /** Valoración de la cifra (texto + tono) y qué significa; ambos opcionales. */
      readonly assessment?: { readonly label: string; readonly tone: "good" | "improvable" | "poor" };
      readonly hint?: string;
    })
  | (MetricTileBase & {
      readonly state: "not-measured";
      readonly value?: never;
      readonly unit?: never;
      readonly qualifier?: never;
      readonly tone?: never;
      readonly assessment?: never;
      readonly hint?: never;
      /** Texto visible en lugar de «—» (p. ej. «Sin dato»); sin él, la ficha conserva «—» y «: no medido». */
      readonly placeholder?: string;
    });

/**
 * Ficha de una cifra. Solo un resultado «Medido» muestra cifra; si no se midió, la ficha enseña «—» y lo dice en
 * texto («no medido») para que nunca parezca un cero ni un dato favorable.
 */
export function MetricTile(props: MetricTileProps) {
  const measured = props.state === "measured";
  const placeholder = props.state === "not-measured" ? props.placeholder : undefined;
  const tone = props.state === "measured" ? (props.tone ?? "default") : "default";
  const classes = ["ds-metric-tile", measured ? null : "ds-metric-tile--not-measured", tone === "fail" ? "ds-metric-tile--fail" : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes} role={props.role} data-state={props.state}>
      <div className="ds-metric-tile__figure" aria-hidden={measured || placeholder !== undefined ? undefined : "true"}>
        {props.state === "measured" ? (
          <>
            {props.qualifier ? <span className="ds-metric-tile__qualifier">{props.qualifier}</span> : null}
            <span className="ds-metric-tile__value">{props.value}</span>
            {props.unit ? <span className="ds-metric-tile__unit">{props.unit}</span> : null}
          </>
        ) : (
          <span className={placeholder === undefined ? "ds-metric-tile__value" : "ds-metric-tile__value ds-metric-tile__value--text"}>
            {placeholder ?? "—"}
          </span>
        )}
      </div>
      <div className="ds-metric-tile__label">
        {props.label}
        {measured || placeholder !== undefined ? null : <span>: no medido</span>}
      </div>
      {props.state === "measured" && props.assessment !== undefined ? (
        <div className="ds-metric-tile__assessment" data-tone={props.assessment.tone}>{props.assessment.label}</div>
      ) : null}
      {props.state === "measured" && props.hint !== undefined ? <div className="ds-metric-tile__hint">{props.hint}</div> : null}
    </div>
  );
}
