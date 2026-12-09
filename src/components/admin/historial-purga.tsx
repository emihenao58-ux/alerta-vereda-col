import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import type { AdminHistoryItem } from "@/lib/admin-data";
import {
  adminPurgePreviewBridge,
  type AdminPurgePreviewTarget,
  type AdminPurgeScenario,
} from "@/lib/admin-purge-preview-bridge";
import "./historial-purga.css";

const TEXTO_CONFIRMACION = "ELIMINAR";
const ESTADOS_PUBLICACION_CERRADA = new Set(["solucionado", "no_solucionado", "retirado"]);

type HistorialPurgaProps = {
  target: AdminPurgePreviewTarget;
  historyId: string;
  titulo: string;
  veredaId?: string | undefined;
};

function estadoElegible(target: AdminPurgePreviewTarget) {
  if (target.tipoRegistro === "reporte") return target.estado === "rechazado";
  return (
    ESTADOS_PUBLICACION_CERRADA.has(target.estado) &&
    typeof target.cerradoEn === "string" &&
    target.cerradoEn.trim().length > 0 &&
    Number.isFinite(Date.parse(target.cerradoEn))
  );
}

function descripcionEscenario(escenario: AdminPurgeScenario | null) {
  if (escenario === "reporte-rechazado") {
    return "La demostración retirará este reporte rechazado sintético del Historial.";
  }
  if (escenario === "reporte-aprobado-cerrado") {
    return "La demostración retirará el reporte sintético y su publicación cerrada vinculada.";
  }
  if (escenario === "publicacion-admin-cerrada") {
    return "La demostración retirará esta publicación administrativa cerrada sintética.";
  }
  return "La clasificación de este registro no está confirmada para la demostración.";
}

export function HistorialPurga({ target, historyId, titulo, veredaId }: HistorialPurgaProps) {
  const { esSuperadmin } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [confirmacion, setConfirmacion] = useState("");
  const autorizadoPorEstado = esSuperadmin && estadoElegible(target);
  const escenario = autorizadoPorEstado ? adminPurgePreviewBridge.scenarioFor(target) : null;
  const simulacionDisponible = adminPurgePreviewBridge.enabled && escenario !== null;
  const confirmacionValida = confirmacion === TEXTO_CONFIRMACION;

  const purgar = useMutation({
    mutationFn: async () => {
      if (!simulacionDisponible || !escenario || confirmacion !== TEXTO_CONFIRMACION) {
        throw new Error("La simulación de purga no está habilitada para este registro.");
      }
      const resultado = await adminPurgePreviewBridge.simulatePurge(target, escenario);
      if (!resultado) throw new Error("No fue posible completar la simulación DEMO.");
    },
    onSuccess: async () => {
      queryClient.setQueryData<AdminHistoryItem[]>(["historial-superadmin"], (actual) =>
        actual?.filter((item) => item.id !== historyId),
      );
      if (target.tipoRegistro === "reporte") {
        queryClient.removeQueries({ queryKey: ["reporte-rechazado-superadmin", target.id] });
      } else {
        queryClient.removeQueries({ queryKey: ["reporte-publico-detalle", target.id] });
      }
      await queryClient.invalidateQueries({ queryKey: ["historial-superadmin"], exact: true });
      setAbierto(false);
      setConfirmacion("");
      toast.success(
        "DEMO · Registro sintético retirado del Historial. No se eliminó ningún dato real.",
      );
      await navigate({
        to: "/reportes/todos",
        search: { contexto: "historial", veredaId },
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cambiarDialogo = (siguiente: boolean) => {
    if (purgar.isPending && !siguiente) return;
    if (!siguiente) setConfirmacion("");
    setAbierto(siguiente);
  };

  if (!autorizadoPorEstado) return null;

  return (
    <section className="admin-history-purge" aria-labelledby="admin-history-purge-title">
      <div className="admin-history-purge__heading">
        <span className="admin-history-purge__icon" aria-hidden="true">
          <AlertTriangle size={18} />
        </span>
        <div>
          <p className="admin-history-purge__eyebrow">Acción irreversible</p>
          <h2 id="admin-history-purge-title">Eliminación definitiva</h2>
        </div>
      </div>
      <p className="admin-history-purge__description">
        Elimina permanentemente este registro y los datos asociados que corresponda eliminar. Esta
        acción no se puede deshacer.
      </p>
      <p className="admin-history-purge__notice" role="note">
        {adminPurgePreviewBridge.enabled
          ? "DEMO aislada · Solo se retirarán datos sintéticos en memoria; no se invocan RPC ni Storage."
          : "Deshabilitada fuera de la DEMO hasta contar con un contrato backend autorizado y verificado."}
      </p>

      <AlertDialog open={abierto} onOpenChange={cambiarDialogo}>
        <AlertDialogTrigger asChild>
          <button
            type="button"
            className="admin-history-purge__trigger"
            disabled={!simulacionDisponible || purgar.isPending}
            aria-describedby="admin-history-purge-availability"
          >
            <Trash2 size={16} aria-hidden="true" /> Eliminar definitivamente
          </button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="admin-history-purge__dialog-warning">
              <AlertTriangle size={19} aria-hidden="true" />
              <span>Acción irreversible · DEMO</span>
            </div>
            <AlertDialogTitle>¿Confirmas la eliminación definitiva?</AlertDialogTitle>
            <AlertDialogDescription>
              {descripcionEscenario(escenario)} En este preview la acción solo modifica fixtures
              sintéticos en memoria y se restablece al recargar. No se elimina ningún dato real.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="admin-history-purge__record" aria-label="Registro seleccionado">
            <strong>{titulo}</strong>
            <span>
              {target.tipoRegistro === "reporte" ? "Reporte rechazado" : "Publicación cerrada"} · ID
              DEMO: {target.id}
            </span>
          </div>
          <label
            className="admin-history-purge__confirmation"
            htmlFor="historial-purga-confirmacion"
          >
            Escribe exactamente <code>ELIMINAR</code> para confirmar
            <input
              id="historial-purga-confirmacion"
              autoComplete="off"
              value={confirmacion}
              onChange={(event) => setConfirmacion(event.target.value)}
              disabled={purgar.isPending}
              className="admin-history-purge__input"
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={purgar.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={!confirmacionValida || purgar.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (confirmacionValida) purgar.mutate();
              }}
              className="admin-history-purge__confirm"
            >
              {purgar.isPending ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 size={16} aria-hidden="true" />
              )}
              {purgar.isPending ? "Simulando…" : "Eliminar definitivamente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <span id="admin-history-purge-availability" className="sr-only">
        {simulacionDisponible
          ? "La simulación está habilitada para este registro sintético."
          : "La acción permanece deshabilitada hasta verificar su contrato de servidor."}
      </span>
    </section>
  );
}
