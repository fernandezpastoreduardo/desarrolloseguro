/** Fuentes citadas como texto: el informe no tiene anclas internas (D-UI-4), así que no se enlazan. */
export function SourceReferences({ titles }: { titles: readonly string[] }) {
  if (titles.length === 0) return null;
  return (
    <p className="ds-fact__note">
      <b>Fuentes:</b> {titles.join("; ")}.
    </p>
  );
}
