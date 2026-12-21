import { METHOD_COPY } from "../../copy/method-copy.js";
import type { MethodModel } from "./method-model.js";

export function MethodVersions({ versions }: Pick<MethodModel, "versions">) {
  return (
    <>
      <h3 className="ds-method__heading">{METHOD_COPY.versionsHeading}</h3>
      <ul className="ds-method__versions">
        {versions.map(({ name, value }) => <li key={name}><b>{name}</b> · {value}</li>)}
      </ul>
    </>
  );
}
