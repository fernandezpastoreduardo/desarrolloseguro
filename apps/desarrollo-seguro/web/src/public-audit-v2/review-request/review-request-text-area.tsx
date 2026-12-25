import type { Ref } from "react";

export const REVIEW_TEXT_LIMIT = 2000;

/** Mismo recuento que el backend: caracteres tras recortar espacios. No se usa maxLength, que trunca al pegar. */
export const reviewTextLength = (value: string): number => Array.from(value.trim()).length;

type Props = { id: string; label: string; value: string; required?: boolean; invalid: boolean; fieldRef: Ref<HTMLTextAreaElement>; onChange: (value: string) => void };

export function ReviewRequestTextArea({ id, label, value, required = false, invalid, fieldRef, onChange }: Props) {
  const length = reviewTextLength(value);
  const tooLong = length > REVIEW_TEXT_LIMIT;
  return (
    <div className="ds-review-request__field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} ref={fieldRef} rows={5} required={required} value={value} aria-invalid={tooLong || invalid} aria-describedby={`${id}-count`} onChange={(event) => onChange(event.target.value)} />
      <p id={`${id}-count`} className={tooLong ? "ds-review-request__count ds-review-request__count--over" : "ds-review-request__count"}>{length} / {REVIEW_TEXT_LIMIT}</p>
    </div>
  );
}
