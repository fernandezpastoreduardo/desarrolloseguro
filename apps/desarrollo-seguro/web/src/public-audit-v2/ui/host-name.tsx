import { Fragment } from "react";

/** Nombre de servidor que, si no cabe en una línea, se parte en sus puntos antes que a mitad de una etiqueta. */
export function HostName({ value }: { value: string }) {
  return <>{value.split(".").map((label, index, labels) => (
    <Fragment key={index}>{index < labels.length - 1 ? <>{label}.<wbr /></> : label}</Fragment>
  ))}</>;
}
