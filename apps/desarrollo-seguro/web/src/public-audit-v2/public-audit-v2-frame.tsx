import type { ReactNode } from "react";
import { PublicAuditV2Announcement } from "./public-audit-v2-announcement.js";
import { PublicAuditV2Shell } from "./public-audit-v2-shell.js";

// La región de aviso vive fuera de las ramas de render: se monta una vez, vacía,
// y solo cambia su texto, para que los lectores de pantalla la anuncien.
export function PublicAuditV2Frame({ announcement, children }: { announcement: string; children: ReactNode }) {
  return (
    <PublicAuditV2Shell>
      <PublicAuditV2Announcement message={announcement} />
      {children}
    </PublicAuditV2Shell>
  );
}
