import { METHOD_COPY } from "../../copy/method-copy.js";
import type { NavigationEventRow } from "./method-navigation-model.js";

/** Navegaciones públicas observadas (solo informes V2). */
export function MethodNavigation({ events }: { events: NavigationEventRow[] }) {
  return (
    <>
      <h3 className="ds-method__heading">{METHOD_COPY.navigationHeading}</h3>
      {events.length === 0
        ? <p>{METHOD_COPY.noNavigation}</p>
        : (
          <ol className="ds-method__navigation" aria-label={METHOD_COPY.navigationLabel}>
            {events.map((event) => (
              <li key={event.key}>
                <strong>{event.label}</strong>
                <span>{event.status}</span>
                <span>{event.context}</span>
                {event.observedAt && <time dateTime={event.observedAt}>{event.observedAtLabel}</time>}
              </li>
            ))}
          </ol>
        )}
      <p>{METHOD_COPY.pathsNotice}</p>
    </>
  );
}
