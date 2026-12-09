import { createFileRoute } from "@tanstack/react-router";
import { AdminSolicitudes } from "@/components/admin/admin-solicitudes";
import { AdminGate, AdminShell } from "@/components/admin/admin-shell";

export const Route = createFileRoute("/admin/solicitudes")({
  component: SolicitudesAdministrativasRoute,
});

function SolicitudesAdministrativasRoute() {
  return (
    <AdminGate access="superadmin">
      <AdminShell area="governance" compactHeader>
        <AdminSolicitudes />
      </AdminShell>
    </AdminGate>
  );
}
