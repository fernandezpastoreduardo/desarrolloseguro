import { useEffect, useRef, type ReactNode } from "react";
import "./category-details-dialog.scss";

export function CategoryDetailsDialog({
  detailsId,
  title,
  children,
  onClose,
}: {
  detailsId: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    closeButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="ds-portal__category-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="ds-portal__category-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${detailsId}-heading`}
      >
        <header className="ds-portal__category-modal-heading">
          <div>
            <p className="ds-portal__eyebrow">Detalle de la evaluación</p>
            <h3 id={`${detailsId}-heading`}>{title}</h3>
          </div>
          <button
            ref={closeButtonRef}
            className="ds-portal__category-modal-close"
            type="button"
            onClick={onClose}
          >
            <span>Cerrar detalle</span>
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="ds-portal__category-details" id={detailsId}>{children}</div>
      </div>
    </div>
  );
}
