/** Cifra de una parte con su barra decorativa; se lee «Parte: N de 100». Sin atributos `style` (CSP). */
export function DimensionScoreValue({ score }: { score: number }) {
  return (
    <>
      <span className="ds-dimension-summary__value">{score}<span className="ds-dimension-summary__hidden"> de 100</span></span>
      <svg className="ds-dimension-summary__meter" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <rect className="ds-dimension-summary__track" width="100" height="4" />
        <rect className="ds-dimension-summary__fill" width={score} height="4" />
      </svg>
    </>
  );
}
