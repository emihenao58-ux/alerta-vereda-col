import { createFileRoute } from "@tanstack/react-router";
import { AdminGate, AdminShell } from "@/components/admin/admin-shell";
import { MapaEnConstruccionContenido } from "../mapa";

export const Route = createFileRoute("/admin/mapa")({
  head: () => ({
    meta: [
      { title: "Mapa · AlertaVereda" },
      {
        name: "description",
        content: "El mapa administrativo de AlertaVereda está en construcción.",
      },
    ],
  }),
  component: MapaSuperadmin,
});

function MapaSuperadmin() {
  return (
    <AdminGate access="superadmin">
      <AdminShell area="gestion" compactHeader>
        <MapaEnConstruccionContenido superadmin />
      </AdminShell>
    </AdminGate>
  );
}
