import { METHOD_COPY } from "../../copy/method-copy.js";
import type { MethodModel } from "./method-model.js";

/** Cronología por fases, en lenguaje técnico dentro del plegable. */
export function MethodTimeline({ interval, stages }: Pick<MethodModel, "interval" | "stages">) {
  return (
    <>
      <p>Intervalo observado: {interval}.</p>
      <ol className="ds-method__timeline" aria-label={METHOD_COPY.timelineLabel}>
        {stages.map((item) => (
          <li key={item.stage} data-state={item.state}>
            <b>{item.label}</b> · {item.stateLabel}
            {item.cause && <> · <span>{item.cause}</span></>}
            {item.time && <span> · {item.time}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
