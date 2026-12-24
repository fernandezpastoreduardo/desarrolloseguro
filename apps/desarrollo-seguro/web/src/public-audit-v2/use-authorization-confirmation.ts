import { useRef, useState } from "react";

/** Estado de la casilla de autorización: sin marcar, `confirm` la señala, le da el foco si se pide y devuelve `false`. */
export function useAuthorizationConfirmation() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState(false);
  const [missing, setMissing] = useState(false);

  return {
    inputRef,
    checked,
    missing,
    change(next: boolean): void {
      setChecked(next);
      if (next) setMissing(false);
    },
    confirm(): boolean {
      setMissing(!checked);
      return checked;
    },
    focus(): void {
      inputRef.current?.focus();
    },
    reset(): void {
      setChecked(false);
      setMissing(false);
    },
  };
}

export type AuthorizationConfirmation = ReturnType<typeof useAuthorizationConfirmation>;
