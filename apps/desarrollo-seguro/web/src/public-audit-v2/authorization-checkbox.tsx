import { useId } from "react";
import { AUTHORIZATION_COPY } from "./copy/request-view-copy.js";
import type { AuthorizationConfirmation } from "./use-authorization-confirmation.js";
import "./authorization-checkbox.scss";

/** Casilla obligatoria de autorización, con su explicación junto a ella cuando falta (dictamen 37, punto 5). */
export function AuthorizationCheckbox({ confirmation, copy = AUTHORIZATION_COPY }: {
  confirmation: AuthorizationConfirmation;
  copy?: { readonly label: string; readonly missing: string };
}) {
  const errorId = useId();
  const { inputRef, checked, missing, change } = confirmation;
  return (
    <div className="ds-authorization">
      <label className="ds-authorization__label">
        <input
          aria-describedby={missing ? errorId : undefined}
          aria-invalid={missing ? true : undefined}
          autoComplete="off"
          checked={checked}
          onChange={(event) => change(event.currentTarget.checked)}
          ref={inputRef}
          required
          type="checkbox"
        />
        <span>{copy.label}</span>
      </label>
      {missing && <p className="ds-authorization__error" id={errorId} role="alert">{copy.missing}</p>}
    </div>
  );
}
