import { createFileRoute } from "@tanstack/react-router";
import { AdminAdministradores } from "@/components/admin/admin-administradores";
import { AdminGate, AdminShell } from "@/components/admin/admin-shell";

export const Route = createFileRoute("/admin/administradores")({
  component: AdministradoresRoute,
});

function AdministradoresRoute() {
  return (
    <AdminGate access="superadmin">
      <AdminShell area="governance" compactHeader>
        <AdminAdministradores />
      </AdminShell>
    </AdminGate>
  );
}
