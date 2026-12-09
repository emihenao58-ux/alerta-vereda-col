import { createFileRoute } from "@tanstack/react-router";
import { AdminGate, AdminShell } from "@/components/admin/admin-shell";
import { normalizarFiltroVereda } from "@/lib/reportes-contexto-admin";
import { MiVeredaContenido } from "../mi-vereda";

export const Route = createFileRoute("/admin/veredas")({
  validateSearch: (search: Record<string, unknown>) => {
    const veredaId = normalizarFiltroVereda(search["veredaId"]);
    return veredaId ? { veredaId } : {};
  },
  head: () => ({
    meta: [
      { title: "Veredas · AlertaVereda" },
      {
        name: "description",
        content:
          "Consulta las publicaciones comunitarias por vereda desde la supervisión territorial.",
      },
    ],
  }),
  component: VeredasSuperadmin,
});

function VeredasSuperadmin() {
  const { veredaId } = Route.useSearch();

  return (
    <AdminGate access="superadmin">
      <AdminShell area="gestion" compactHeader>
        <MiVeredaContenido variante="superadmin" veredaInicialId={veredaId} />
      </AdminShell>
    </AdminGate>
  );
}
