import type { InternalAuditCriterionId, InternalAuditPublicSummary } from "./public-scan-contract.js";
import { formatPublicDate } from "./public-date-format.js";

const INTERNAL_AUDIT_COPY: Record<InternalAuditCriterionId, { label: string; pass: string; fail: string }> = {
  "infrastructure.tls": { label: "Conexión protegida", pass: "La conexión observada protege la información durante el envío.", fail: "Una conexión débil podría dejar la información expuesta o permitir que se altere durante el envío." },
  "infrastructure.headers": { label: "Protecciones del navegador", pass: "La respuesta incluye las protecciones del navegador comprobadas.", fail: "El navegador podría carecer de barreras que ayudan a frenar algunos ataques." },
  "infrastructure.network": { label: "Acceso a servicios", pass: "Los servicios comprobados responden dentro del alcance previsto.", fail: "Podrían quedar accesibles servicios que deberían permanecer restringidos." },
  "application.dependencies": { label: "Programas que usa la aplicación", pass: "Los programas revisados no muestran señales de riesgo conocidas en esta comprobación.", fail: "Un programa con riesgos conocidos podría afectar al funcionamiento o a la protección de la aplicación." },
  "application.secrets": { label: "Protección de claves de acceso", pass: "La revisión no encontró claves de acceso expuestas en los archivos de la aplicación.", fail: "Una clave expuesta podría permitir el acceso sin autorización a servicios o información." },
  "authentication.authorization": { label: "Acceso a cuentas y funciones", pass: "Las pruebas comprobaron que cada función revisada respeta quién puede usarla.", fail: "Una persona podría acceder a información o funciones que no le corresponden." },
  "quality.e2e": { label: "Recorridos principales", pass: "Las tareas principales comprobadas se completaron correctamente.", fail: "Algunas tareas importantes podrían no completarse como se espera." },
  "quality.accessibility": { label: "Accesibilidad", pass: "Las comprobaciones de accesibilidad cubiertas no encontraron barreras críticas.", fail: "Algunas personas podrían encontrar barreras para utilizar la aplicación." },
  "performance.page_load": { label: "Rapidez de carga y respuesta", pass: "La aplicación respondió dentro de los límites comprobados.", fail: "La aplicación podría tardar en mostrar contenido o responder a una acción." },
  "privacy.cookies": { label: "Datos guardados en el navegador", pass: "La comprobación no encontró almacenamiento de seguimiento no permitido.", fail: "Podrían guardarse datos de seguimiento o preferencias de forma no esperada." },
  "privacy.third_parties": { label: "Conexiones con otros servicios", pass: "Los servicios externos observados coinciden con la información publicada por Grumphya.", fail: "Podría compartirse información con servicios externos de forma no esperada." },
  "privacy.consent": { label: "Elección de privacidad", pass: "Las preferencias de privacidad comprobadas se respetaron.", fail: "La elección de privacidad podría no respetarse correctamente." },
  "ethics.transparency": { label: "Información sobre servicios externos", pass: "La información publicada incluye los servicios externos revisados.", fail: "Las personas podrían no saber qué servicios participan o para qué se usan." },
  "ai.disclosure": { label: "Información sobre inteligencia artificial", pass: "La información revisada explica dónde participa la inteligencia artificial.", fail: "Podría faltar información sobre el uso de inteligencia artificial." },
};

const INTERNAL_AUDIT_GROUPS: Array<{ title: string; criteria: InternalAuditCriterionId[] }> = [
  { title: "Conexión y protección", criteria: ["infrastructure.tls", "infrastructure.headers", "infrastructure.network"] },
  { title: "Aplicación y acceso", criteria: ["application.dependencies", "application.secrets", "authentication.authorization"] },
  { title: "Uso y experiencia", criteria: ["quality.e2e", "quality.accessibility", "performance.page_load"] },
  { title: "Datos e información", criteria: ["privacy.cookies", "privacy.third_parties", "privacy.consent", "ethics.transparency", "ai.disclosure"] },
];

export function InternalAuditSummary({
  summary,
  state,
}: {
  summary: InternalAuditPublicSummary | null;
  state: "running" | "review" | "complete";
}) {
  const running = state === "running";
  const complete = state === "complete" && summary?.status === "complete";
  const review = !running && !complete;
  const states = new Map(summary?.criteria.map((criterion) => [criterion.id, criterion.status]));
  return (
    <section className="ds-portal__internal-audit" aria-labelledby="internal-audit-heading" data-status={running ? "running" : review ? "review" : "complete"} aria-busy={running}>
      <p className="ds-portal__eyebrow">Transparencia sobre la aplicación</p>
      <h3 id="internal-audit-heading">Lo que ocurre dentro de Grumphya</h3>
      <p>Grumphya ha decidido permitir una revisión de aspectos internos de su aplicación y compartir los resultados. Así puedes conocer más sobre cómo funciona y se protege. Estas comprobaciones amplían la información visible desde fuera; no cambian las notas de Ética o Privacidad ni garantizan que no vaya a haber problemas.</p>
      <p className="ds-portal__internal-audit-status" role="status" aria-live="polite" aria-atomic="true">
        {running
          ? <><span className="ds-portal__spinner" aria-hidden="true" />El informe se está actualizando. Estos resultados aparecerán cuando termine.</>
          : review
            ? "En revisión · todavía no hay un resultado vigente para mostrar."
            : summary?.observedAt
              ? `Revisión completada el ${formatPublicDate(summary.observedAt)}.`
              : "Revisión completada; la fecha no está disponible."}
      </p>
      <div className="ds-portal__internal-audit-groups">
        {INTERNAL_AUDIT_GROUPS.map((group, index) => (
          <section className="ds-portal__internal-audit-group" key={group.title} aria-labelledby={`internal-audit-group-${index}`}>
            <h4 id={`internal-audit-group-${index}`}>{group.title}</h4>
            <ul className="ds-portal__internal-audit-list">
              {group.criteria.map((id) => {
                const status = review ? "unknown" : states.get(id) ?? "unknown";
                const copy = INTERNAL_AUDIT_COPY[id];
                const label = status === "pass" ? "Correcto" : status === "fail" ? "Atención" : status === "not_applicable" ? "No aplica" : running ? "Pendiente" : "En revisión";
                const description = status === "pass" ? copy.pass : status === "fail" ? copy.fail : status === "not_applicable" ? "Este aspecto no corresponde a la configuración observada." : running ? "El resultado estará disponible cuando termine la revisión." : "Todavía no hay un resultado vigente para este aspecto.";
                return <li key={id} data-status={status}><div><strong>{copy.label}</strong><p>{description}</p></div><span className="ds-portal__internal-audit-state" data-status={status}>{label}</span></li>;
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
