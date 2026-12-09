import { createFileRoute } from "@tanstack/react-router";
import { AdminGate, AdminShell } from "@/components/admin/admin-shell";
import { CentroGestionReportes } from "@/components/admin/centro-gestion-reportes";
import { normalizarFiltroVereda } from "@/lib/reportes-contexto-admin";

export const Route = createFileRoute("/admin/reportes")({
  validateSearch: (search: Record<string, unknown>) => {
    const veredaId = normalizarFiltroVereda(search["veredaId"]);
    return veredaId ? { veredaId } : {};
  },
  component: ReportesSuperadminRoute,
});

function ReportesSuperadminRoute() {
  const { veredaId } = Route.useSearch();
  return (
    <AdminGate access="superadmin">
      <AdminShell area="gestion" compactHeader>
        <CentroGestionReportes initialVeredaId={veredaId} />
      </AdminShell>
    </AdminGate>
  );
}
