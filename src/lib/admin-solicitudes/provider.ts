import { supabase } from "@/integrations/supabase/client";
import { contarSolicitudesRecibidasEsteMes, normalizarMotivoRechazo } from "./logic";
import type {
  AdminSolicitudAsignacionActiva,
  AdminSolicitudDatos,
  AdminSolicitudEvento,
  AdminSolicitudVereda,
  RegistroSolicitudDemo,
} from "./types";

const CAMPOS_PERFIL_SOLICITUD =
  "id, nombre, rol, estado_solicitud, estado_cuenta, vereda_solicitada_id, vereda_id, created_at, solicitud_razon";

export const solicitudesAdminDemoHabilitadas = false;

export async function cargarVeredasParaSolicitud(): Promise<AdminSolicitudVereda[]> {
  const { data, error } = await supabase
    .from("veredas")
    .select("id, nombre, activa, created_at, updated_at")
    .eq("activa", true)
    .order("nombre");
  if (error) throw error;
  return (data ?? []).map((vereda) => ({
    id: vereda.id,
    nombre: vereda.nombre,
    activa: vereda.activa,
  }));
}

export async function cargarSolicitudesAdmin(): Promise<AdminSolicitudDatos> {
  const [solicitudesResult, veredasResult, asignacionesResult] = await Promise.all([
    supabase
      .from("perfiles")
      .select(CAMPOS_PERFIL_SOLICITUD)
      .in("rol", ["pendiente", "admin_vereda"])
      .in("estado_solicitud", ["pendiente", "aprobada", "rechazada"])
      .not("vereda_solicitada_id", "is", null)
      .order("created_at", { ascending: true }),
    supabase.from("veredas").select("id, nombre, activa, created_at, updated_at").order("nombre"),
    supabase
      .from("admin_asignaciones")
      .select(
        "id, perfil_id, vereda_id, estado, vigente_desde, vigente_hasta, asignado_por, motivo, created_at",
      )
      .eq("estado", "activa")
      .is("vigente_hasta", null),
  ]);

  if (solicitudesResult.error) throw solicitudesResult.error;
  if (veredasResult.error) throw veredasResult.error;
  if (asignacionesResult.error) throw asignacionesResult.error;

  const solicitudes = (solicitudesResult.data ?? []).map((perfil) => {
    const historial: AdminSolicitudEvento[] = [{ tipo: "enviada", fecha: perfil.created_at }];
    if (perfil.estado_solicitud === "aprobada") {
      historial.push({ tipo: "aprobada" as const, fecha: null });
    }
    if (perfil.estado_solicitud === "rechazada") {
      historial.push({
        tipo: "rechazada" as const,
        fecha: null,
        motivo: normalizarMotivoRechazo(perfil.solicitud_razon ?? "") || null,
      });
    }

    return {
      id: perfil.id,
      nombre: perfil.nombre?.trim() || "Sin nombre",
      correo: null,
      telefono: null,
      cargoComunitario: null,
      veredaSolicitadaId: perfil.vereda_solicitada_id,
      fechaSolicitud: perfil.created_at,
      estado: perfil.estado_solicitud,
      motivoSolicitante: null,
      historial,
    };
  });

  const veredas: AdminSolicitudVereda[] = (veredasResult.data ?? []).map((vereda) => ({
    id: vereda.id,
    nombre: vereda.nombre,
    activa: vereda.activa,
  }));
  const asignacionesActivas: AdminSolicitudAsignacionActiva[] = (asignacionesResult.data ?? []).map(
    (asignacion) => ({
      veredaId: asignacion.vereda_id,
      perfilId: asignacion.perfil_id,
      vigenteHasta: asignacion.vigente_hasta,
    }),
  );

  return {
    solicitudes,
    veredas,
    asignacionesActivas,
    totalMes: contarSolicitudesRecibidasEsteMes(solicitudes),
  };
}

export async function aprobarSolicitudAdmin(
  perfilId: string,
  veredaSolicitadaId: string,
): Promise<void> {
  if (!perfilId || !veredaSolicitadaId) {
    throw new Error("No se puede aprobar una solicitud sin perfil y vereda solicitada.");
  }

  const { data: asignaciones, error: consultaError } = await supabase
    .from("admin_asignaciones")
    .select("id")
    .eq("vereda_id", veredaSolicitadaId)
    .eq("estado", "activa")
    .is("vigente_hasta", null)
    .limit(1);
  if (consultaError) throw consultaError;
  if ((asignaciones ?? []).length > 0) {
    throw new Error(
      "Esta vereda ya tiene una asignación administrativa activa. No se puede sustituir desde Solicitudes; revisa Administradores.",
    );
  }

  const { error } = await supabase.rpc("aprobar_solicitud_admin", {
    p_perfil_id: perfilId,
    p_vereda_id: veredaSolicitadaId,
  });
  if (error) throw error;
}

export async function rechazarSolicitudAdmin(perfilId: string, motivo: string): Promise<void> {
  const motivoLimpio = normalizarMotivoRechazo(motivo);
  if (!perfilId || !motivoLimpio) {
    throw new Error("Para rechazar una solicitud debes indicar un motivo.");
  }
  const { error } = await supabase.rpc("rechazar_solicitud_admin", {
    p_perfil_id: perfilId,
    p_motivo: motivoLimpio,
  });
  if (error) throw error;
}

export async function enviarSolicitudAdminReal(input: {
  correo: string;
  contrasena: string;
  nombre: string;
  veredaSolicitadaId: string;
  emailRedirectTo: string;
}): Promise<void> {
  const { error } = await supabase.auth.signUp({
    email: input.correo,
    password: input.contrasena,
    options: {
      emailRedirectTo: input.emailRedirectTo,
      data: {
        nombre: input.nombre.trim(),
        vereda_solicitada_id: input.veredaSolicitadaId,
        solicitud_admin: true,
      },
    },
  });
  if (error) throw error;
}

/** La implementación normal falla cerrada: nunca transforma el registro real en una DEMO. */
export async function enviarSolicitudAdminDemo(_input: RegistroSolicitudDemo): Promise<void> {
  throw new Error("La simulación de solicitudes solo está disponible en el preview DEMO aislado.");
}
