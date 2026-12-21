import { METHOD_COPY } from "../../copy/method-copy.js";
import type { MethodModel } from "./method-model.js";

export function MethodRedirects({ redirects }: Pick<MethodModel, "redirects">) {
  return (
    <>
      <h3 className="ds-method__heading">{METHOD_COPY.redirectsHeading}</h3>
      {redirects.length === 0
        ? <p>{METHOD_COPY.noRedirects}</p>
        : <ol className="ds-method__redirects">{redirects.map(({ key, text }) => <li key={key}>{text}</li>)}</ol>}
    </>
  );
}
