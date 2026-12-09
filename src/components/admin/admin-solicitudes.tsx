import { useMemo, useReducer, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clipboard,
  Clock3,
  FilterX,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  UserRoundCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getReportPageCount, getReportPageRange } from "@/lib/admin-report-pagination";
import {
  construirTimelineSolicitud,
  contarSolicitudesPendientes,
  ESTADOS_SOLICITUDES_VISIBLES,
  ESTADO_DIALOGO_RECHAZO_CERRADO,
  exigirAccionesSolicitudEnDemo,
  filtrarSolicitudesAdmin,
  normalizarMotivoRechazo,
  obtenerSolicitudesEnBandeja,
  reducirDialogoRechazoSolicitud,
  type FiltroEstadoSolicitud,
} from "@/lib/admin-solicitudes/logic";
import {
  aprobarSolicitudAdmin,
  cargarSolicitudesAdmin,
  rechazarSolicitudAdmin,
  solicitudesAdminDemoHabilitadas,
} from "@/lib/admin-solicitudes/provider";
import type { AdminSolicitudEstado, AdminSolicitudVista } from "@/lib/admin-solicitudes/types";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import "@/components/admin/admin-solicitudes.css";

const PAGE_SIZE = 6;
const QUERY_KEY = ["m6-solicitudes-admin"] as const;

const STATUS_LABEL: Record<AdminSolicitudEstado, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
  suspendida: "Suspendida",
  retirada: "Retirada",
};

const STATUS_FILTER_OPTIONS: { value: Exclude<FiltroEstadoSolicitud, "todas">; label: string }[] = [
  { value: ESTADOS_SOLICITUDES_VISIBLES[0], label: "Pendiente" },
  { value: ESTADOS_SOLICITUDES_VISIBLES[1], label: "Rechazada" },
];

const TIMELINE_LABEL: Record<"enviada" | "revision" | "rechazada", string> = {
  enviada: "Solicitud enviada",
  revision: "En revisión",
  rechazada: "Solicitud rechazada",
};

function fechaCorta(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeZone: "America/Bogota",
  }).format(date);
}

export function AdminSolicitudes() {
  const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState("");
  const [filtroVereda, setFiltroVereda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoSolicitud>("todas");
  const [pagina, setPagina] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogoRechazo, dispatchDialogoRechazo] = useReducer(
    reducirDialogoRechazoSolicitud,
    ESTADO_DIALOGO_RECHAZO_CERRADO,
  );
  const [copiado, setCopiado] = useState(false);
  const detalleRef = useRef<HTMLElement>(null);

  const solicitudesQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: cargarSolicitudesAdmin,
  });

  const dataset = solicitudesQuery.data;
  const solicitudesEnBandeja = useMemo(
    () => obtenerSolicitudesEnBandeja(dataset?.solicitudes ?? []),
    [dataset?.solicitudes],
  );
  const veredasPorId = useMemo(
    () => new Map((dataset?.veredas ?? []).map((vereda) => [vereda.id, vereda.nombre])),
    [dataset?.veredas],
  );
  const ocupadas = useMemo(
    () => new Set((dataset?.asignacionesActivas ?? []).map((asignacion) => asignacion.veredaId)),
    [dataset?.asignacionesActivas],
  );
  const filtradas = useMemo(
    () =>
      filtrarSolicitudesAdmin(solicitudesEnBandeja, {
        busqueda,
        veredaId: filtroVereda,
        estado: filtroEstado,
        veredasPorId,
      }),
    [busqueda, filtroEstado, filtroVereda, solicitudesEnBandeja, veredasPorId],
  );
  const cantidadPaginas = getReportPageCount(filtradas.length, PAGE_SIZE);
  const paginaSegura = Math.min(pagina, cantidadPaginas - 1);
  const rangoPagina = getReportPageRange(paginaSegura, PAGE_SIZE);
  const paginaSolicitudes = filtradas.slice(rangoPagina.from, rangoPagina.to + 1);
  const seleccionada =
    filtradas.find((solicitud) => solicitud.id === selectedId) ?? filtradas[0] ?? null;
  const pendientes = contarSolicitudesPendientes(dataset?.solicitudes ?? []);
  const filtrosActivos = Boolean(busqueda || filtroVereda || filtroEstado !== "todas");

  const invalidar = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const aprobar = useMutation({
    mutationFn: ({ id, veredaId }: { id: string; veredaId: string }) => {
      exigirAccionesSolicitudEnDemo(solicitudesAdminDemoHabilitadas);
      return aprobarSolicitudAdmin(id, veredaId);
    },
    onSuccess: () => {
      toast.success(
        solicitudesAdminDemoHabilitadas
          ? "DEMO: aprobación simulada solo en memoria; no se modificó ningún dato real."
          : "Solicitud aprobada y vereda solicitada asignada.",
      );
      void invalidar();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rechazar = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) => {
      exigirAccionesSolicitudEnDemo(solicitudesAdminDemoHabilitadas);
      return rechazarSolicitudAdmin(id, motivo);
    },
    onSuccess: () => {
      toast.success(
        solicitudesAdminDemoHabilitadas
          ? "DEMO: rechazo simulado solo en memoria; no se modificó ningún dato real."
          : "Solicitud rechazada.",
      );
      dispatchDialogoRechazo({ tipo: "cerrar" });
      void invalidar();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const limpiarFiltros = () => {
    setBusqueda("");
    setFiltroVereda("");
    setFiltroEstado("todas");
    setPagina(0);
  };

  const cambiarDialogoRechazo = (abierto: boolean) => {
    if (abierto && solicitudesAdminDemoHabilitadas && seleccionada?.estado === "pendiente") {
      dispatchDialogoRechazo({ tipo: "abrir", solicitudId: seleccionada.id });
      return;
    }
    if (!abierto && !rechazar.isPending) dispatchDialogoRechazo({ tipo: "cerrar" });
  };

  const confirmarRechazo = () => {
    const motivo = normalizarMotivoRechazo(dialogoRechazo.motivo);
    if (
      !solicitudesAdminDemoHabilitadas ||
      !dialogoRechazo.solicitudId ||
      !motivo ||
      rechazar.isPending
    ) {
      return;
    }
    rechazar.mutate({ id: dialogoRechazo.solicitudId, motivo });
  };

  const seleccionarSolicitud = (solicitud: AdminSolicitudVista) => {
    setSelectedId(solicitud.id);
    if (window.matchMedia("(max-width: 900px)").matches) {
      window.requestAnimationFrame(() =>
        detalleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    }
  };

  const copiarIdentificador = async () => {
    if (!seleccionada) return;
    try {
      await navigator.clipboard.writeText(seleccionada.id);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1800);
    } catch {
      toast.error("No se pudo copiar el identificador. Selecciónalo y cópialo manualmente.");
    }
  };

  const veredaSolicitada = seleccionada?.veredaSolicitadaId
    ? (veredasPorId.get(seleccionada.veredaSolicitadaId) ?? "Vereda no disponible")
    : null;
  const solicitudOcupada = Boolean(
    seleccionada?.veredaSolicitadaId && ocupadas.has(seleccionada.veredaSolicitadaId),
  );
  const sinVereda = Boolean(seleccionada && !seleccionada.veredaSolicitadaId);

  return (
    <section className="admin-solicitudes" aria-labelledby="admin-solicitudes-title">
      <header className="admin-solicitudes-heading">
        <div>
          <h1 id="admin-solicitudes-title">Solicitudes de administradores</h1>
          <p className="admin-solicitudes-description">
            Revisa las solicitudes de acceso y su vereda antes de tomar una decisión.
          </p>
        </div>
      </header>

      {solicitudesAdminDemoHabilitadas && (
        <div className="admin-solicitudes-demo-banner" role="note">
          <ShieldAlert size={18} aria-hidden="true" />
          <p>
            <strong>DEMO aislada · datos ficticios.</strong> Las acciones solo cambian fixtures en
            memoria. No se conecta a Supabase ni se modifican cuentas reales.
          </p>
        </div>
      )}

      <div className="admin-solicitudes-metrics" aria-label="Indicadores de solicitudes">
        <article className="admin-solicitudes-metric">
          <span className="admin-solicitudes-metric-icon is-pending" aria-hidden="true">
            <Clock3 size={20} />
          </span>
          <div>
            <p>Solicitudes pendientes</p>
            <strong>
              {solicitudesQuery.isLoading ? "…" : solicitudesQuery.isError ? "—" : pendientes}
            </strong>
          </div>
        </article>
        <article className="admin-solicitudes-metric">
          <span className="admin-solicitudes-metric-icon is-month" aria-hidden="true">
            <UserRoundCheck size={20} />
          </span>
          <div>
            <p>Recibidas este mes</p>
            <strong>
              {solicitudesQuery.isLoading
                ? "…"
                : solicitudesQuery.isError || dataset?.totalMes == null
                  ? "—"
                  : dataset.totalMes}
            </strong>
            {dataset?.totalMes == null &&
              !solicitudesQuery.isLoading &&
              !solicitudesQuery.isError && <small>Dato no disponible en el contrato actual.</small>}
          </div>
        </article>
      </div>

      <section className="admin-solicitudes-filters" aria-label="Búsqueda y filtros">
        <label className="admin-solicitudes-search" htmlFor="admin-solicitudes-search">
          <span>Buscar por nombre, correo o vereda</span>
          <span className="admin-solicitudes-input-wrap">
            <Search size={18} aria-hidden="true" />
            <input
              id="admin-solicitudes-search"
              type="search"
              value={busqueda}
              onChange={(event) => {
                setBusqueda(event.currentTarget.value);
                setPagina(0);
              }}
              placeholder="Escribe para buscar…"
              autoComplete="off"
            />
          </span>
        </label>
        <label htmlFor="admin-solicitudes-filter-village">
          <span>Vereda</span>
          <select
            id="admin-solicitudes-filter-village"
            value={filtroVereda}
            onChange={(event) => {
              setFiltroVereda(event.currentTarget.value);
              setPagina(0);
            }}
          >
            <option value="">Todas las veredas</option>
            {(dataset?.veredas ?? []).map((vereda) => (
              <option key={vereda.id} value={vereda.id}>
                {vereda.nombre}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="admin-solicitudes-filter-status">
          <span>Estado</span>
          <select
            id="admin-solicitudes-filter-status"
            value={filtroEstado}
            onChange={(event) => {
              setFiltroEstado(event.currentTarget.value as FiltroEstadoSolicitud);
              setPagina(0);
            }}
          >
            <option value="todas">Todos los estados</option>
            {STATUS_FILTER_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="admin-solicitudes-clear"
          onClick={limpiarFiltros}
          disabled={!filtrosActivos}
        >
          <FilterX size={16} aria-hidden="true" />
          Limpiar filtros
        </button>
      </section>

      {solicitudesQuery.isError ? (
        <div className="admin-solicitudes-state is-error" role="alert">
          <AlertCircle size={24} aria-hidden="true" />
          <div>
            <h2>No pudimos cargar las solicitudes</h2>
            <p>Intenta de nuevo. No se realizaron cambios.</p>
            <button type="button" onClick={() => void solicitudesQuery.refetch()}>
              Reintentar
            </button>
          </div>
        </div>
      ) : solicitudesQuery.isLoading ? (
        <div className="admin-solicitudes-state" role="status" aria-live="polite">
          <span className="admin-solicitudes-spinner" aria-hidden="true" />
          <p>Cargando solicitudes…</p>
        </div>
      ) : filtradas.length === 0 ? (
        <div className="admin-solicitudes-state" role="status">
          <Clipboard size={25} aria-hidden="true" />
          <h2>{solicitudesEnBandeja.length ? "No hay resultados" : "No hay solicitudes"}</h2>
          <p>
            {solicitudesEnBandeja.length
              ? "Prueba otros criterios o limpia los filtros aplicados."
              : "Cuando haya solicitudes disponibles, aparecerán aquí."}
          </p>
          {filtrosActivos && (
            <button type="button" onClick={limpiarFiltros}>
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="admin-solicitudes-workspace">
          <section
            className="admin-solicitudes-list-panel"
            aria-labelledby="admin-solicitudes-list-title"
          >
            <div className="admin-solicitudes-panel-heading">
              <div>
                <h2 id="admin-solicitudes-list-title">Solicitudes recibidas</h2>
                <p aria-live="polite">
                  {filtradas.length === 1 ? "1 resultado" : `${filtradas.length} resultados`}
                  {solicitudesQuery.isFetching ? " · Actualizando…" : ""}
                </p>
              </div>
              <span className="admin-solicitudes-total-badge">{filtradas.length}</span>
            </div>

            <ul className="admin-solicitudes-list">
              {paginaSolicitudes.map((solicitud) => {
                const selected = seleccionada?.id === solicitud.id;
                const village = solicitud.veredaSolicitadaId
                  ? (veredasPorId.get(solicitud.veredaSolicitadaId) ?? "Vereda no disponible")
                  : "Sin vereda solicitada";
                return (
                  <li key={solicitud.id}>
                    <button
                      type="button"
                      className={`admin-solicitudes-list-item${selected ? " is-selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => seleccionarSolicitud(solicitud)}
                    >
                      <span className="admin-solicitudes-list-avatar" aria-hidden="true">
                        <UserRound size={20} />
                      </span>
                      <span className="admin-solicitudes-list-copy">
                        <span className="admin-solicitudes-list-name">{solicitud.nombre}</span>
                        <span className="admin-solicitudes-list-village">
                          <MapPin size={14} aria-hidden="true" />
                          {village}
                        </span>
                        <span className={`admin-solicitudes-status is-${solicitud.estado}`}>
                          {STATUS_LABEL[solicitud.estado]}
                        </span>
                      </span>
                      <span className="admin-solicitudes-list-date">
                        {fechaCorta(solicitud.fechaSolicitud) ?? "Fecha no disponible"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <nav className="admin-solicitudes-pagination" aria-label="Paginación de solicitudes">
              <span>
                Mostrando {rangoPagina.from + 1}–{Math.min(rangoPagina.to + 1, filtradas.length)} de{" "}
                {filtradas.length}
              </span>
              <div>
                <button
                  type="button"
                  onClick={() => setPagina((actual) => Math.max(0, actual - 1))}
                  disabled={paginaSegura === 0}
                  aria-label="Página anterior"
                >
                  Anterior
                </button>
                <span aria-current="page">
                  {paginaSegura + 1} / {cantidadPaginas}
                </span>
                <button
                  type="button"
                  onClick={() => setPagina((actual) => Math.min(cantidadPaginas - 1, actual + 1))}
                  disabled={paginaSegura >= cantidadPaginas - 1}
                  aria-label="Página siguiente"
                >
                  Siguiente
                </button>
              </div>
            </nav>
          </section>

          {seleccionada && (
            <article
              className="admin-solicitudes-detail-panel"
              aria-labelledby="admin-solicitudes-detail-title"
              ref={detalleRef}
            >
              <header className="admin-solicitudes-detail-heading">
                <span className="admin-solicitudes-detail-avatar" aria-hidden="true">
                  <UserRound size={26} />
                </span>
                <div className="admin-solicitudes-detail-title-wrap">
                  <p className="admin-solicitudes-detail-kicker">Detalle de la solicitud</p>
                  <h2 id="admin-solicitudes-detail-title">{seleccionada.nombre}</h2>
                  {seleccionada.cargoComunitario && <p>{seleccionada.cargoComunitario}</p>}
                </div>
                <span className={`admin-solicitudes-status is-${seleccionada.estado}`}>
                  {STATUS_LABEL[seleccionada.estado]}
                </span>
              </header>

              <section
                className="admin-solicitudes-detail-section"
                aria-labelledby="admin-solicitudes-contact-title"
              >
                <h3 id="admin-solicitudes-contact-title">Contacto y solicitud</h3>
                <dl className="admin-solicitudes-contact-grid">
                  <div>
                    <dt>
                      <Mail size={15} aria-hidden="true" /> Correo electrónico
                    </dt>
                    <dd>{seleccionada.correo || "No disponible en el registro actual"}</dd>
                  </div>
                  <div>
                    <dt>
                      <Phone size={15} aria-hidden="true" /> Teléfono de contacto
                    </dt>
                    <dd>{seleccionada.telefono || "No disponible en el registro actual"}</dd>
                  </div>
                  <div>
                    <dt>
                      <MapPin size={15} aria-hidden="true" /> Vereda solicitada
                    </dt>
                    <dd>{veredaSolicitada ?? "No disponible"}</dd>
                  </div>
                  <div>
                    <dt>
                      <Clock3 size={15} aria-hidden="true" /> Fecha de solicitud
                    </dt>
                    <dd>{fechaCorta(seleccionada.fechaSolicitud) ?? "No disponible"}</dd>
                  </div>
                </dl>
              </section>

              {seleccionada.motivoSolicitante?.trim() && (
                <section
                  className="admin-solicitudes-reason"
                  aria-labelledby="admin-solicitudes-reason-title"
                >
                  <h3 id="admin-solicitudes-reason-title">Motivo de la solicitud</h3>
                  <p>{seleccionada.motivoSolicitante}</p>
                </section>
              )}

              {seleccionada.notaContexto && (
                <p className="admin-solicitudes-context-note" role="note">
                  <AlertCircle size={16} aria-hidden="true" /> {seleccionada.notaContexto}
                </p>
              )}

              <section
                className="admin-solicitudes-timeline-section"
                aria-labelledby="admin-solicitudes-timeline-title"
              >
                <h3 id="admin-solicitudes-timeline-title">Historial de la solicitud</h3>
                <ol className="admin-solicitudes-timeline">
                  {construirTimelineSolicitud(seleccionada).map((hito, index) => (
                    <li key={`${hito.tipo}-${index}`} className={`is-${hito.estadoVisual}`}>
                      <span className="admin-solicitudes-timeline-marker" aria-hidden="true">
                        {hito.estadoVisual === "completado" ? (
                          <Check size={14} />
                        ) : hito.estadoVisual === "rechazado" ? (
                          <XCircle size={14} />
                        ) : null}
                      </span>
                      <div>
                        <strong>{TIMELINE_LABEL[hito.tipo]}</strong>
                        {hito.fecha && <time dateTime={hito.fecha}>{fechaCorta(hito.fecha)}</time>}
                        {hito.detalle && <p>{hito.detalle}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <details className="admin-solicitudes-technical">
                <summary>Identificación técnica</summary>
                <div>
                  <p>
                    <strong>ID de perfil</strong>
                  </p>
                  <p>
                    Código interno que permite identificar este registro dentro de AlertaVereda.
                  </p>
                  <code>{seleccionada.id}</code>
                  <button type="button" onClick={() => void copiarIdentificador()}>
                    {copiado ? (
                      <CheckCircle2 size={15} aria-hidden="true" />
                    ) : (
                      <Clipboard size={15} aria-hidden="true" />
                    )}
                    {copiado ? "Copiado" : "Copiar identificador"}
                  </button>
                </div>
              </details>

              {seleccionada.estado === "pendiente" && (
                <section className="admin-solicitudes-actions" aria-label="Resolver solicitud">
                  <h3>Decisión</h3>
                  {!solicitudesAdminDemoHabilitadas && (
                    <p className="admin-solicitudes-context-note" role="note">
                      <ShieldAlert size={16} aria-hidden="true" /> Las acciones de aprobación y
                      rechazo están deshabilitadas fuera de la DEMO hasta autorizar y verificar sus
                      contratos backend.
                    </p>
                  )}
                  {solicitudOcupada && (
                    <p className="admin-solicitudes-blocked-note" role="alert">
                      <ShieldAlert size={17} aria-hidden="true" />
                      Esta vereda ya tiene una asignación activa. No se puede sustituir al
                      administrador automáticamente desde Solicitudes; conserva esta decisión para
                      la etapa administrativa.
                    </p>
                  )}
                  {sinVereda && (
                    <p className="admin-solicitudes-blocked-note" role="alert">
                      La solicitud no tiene una vereda asociada, por lo que no puede aprobarse
                      directamente.
                    </p>
                  )}
                  {!solicitudOcupada && !sinVereda && (
                    <button
                      type="button"
                      className="admin-solicitudes-approve"
                      onClick={() =>
                        aprobar.mutate({
                          id: seleccionada.id,
                          veredaId: seleccionada.veredaSolicitadaId as string,
                        })
                      }
                      disabled={
                        !solicitudesAdminDemoHabilitadas || aprobar.isPending || rechazar.isPending
                      }
                    >
                      <CheckCircle2 size={17} aria-hidden="true" />
                      {aprobar.isPending ? "Procesando…" : "Aprobar solicitud"}
                    </button>
                  )}
                  <Dialog open={dialogoRechazo.abierto} onOpenChange={cambiarDialogoRechazo}>
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        className="admin-solicitudes-reject"
                        disabled={
                          !solicitudesAdminDemoHabilitadas ||
                          rechazar.isPending ||
                          aprobar.isPending
                        }
                      >
                        <XCircle size={17} aria-hidden="true" />
                        Rechazar solicitud
                      </button>
                    </DialogTrigger>
                    <DialogContent className="admin-solicitudes-reject-dialog">
                      <DialogHeader className="admin-solicitudes-reject-dialog-header">
                        <DialogTitle>Rechazar solicitud de administrador</DialogTitle>
                        <DialogDescription>
                          Indica el motivo. La solicitud solo se rechazará al confirmar esta acción.
                        </DialogDescription>
                      </DialogHeader>
                      <form
                        className="admin-solicitudes-reject-dialog-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          confirmarRechazo();
                        }}
                      >
                        <label htmlFor="admin-solicitudes-rejection-reason">
                          Motivo del rechazo (obligatorio)
                        </label>
                        <textarea
                          id="admin-solicitudes-rejection-reason"
                          rows={4}
                          value={dialogoRechazo.motivo}
                          onChange={(event) =>
                            dispatchDialogoRechazo({
                              tipo: "editar-motivo",
                              motivo: event.currentTarget.value,
                            })
                          }
                          placeholder="Explica brevemente la razón de la decisión…"
                          required
                          autoFocus
                        />
                        <DialogFooter className="admin-solicitudes-reject-dialog-footer">
                          <DialogClose asChild>
                            <button
                              type="button"
                              className="admin-solicitudes-reject-dialog-cancel"
                              disabled={rechazar.isPending}
                            >
                              Cancelar
                            </button>
                          </DialogClose>
                          <button
                            type="submit"
                            className="admin-solicitudes-reject-dialog-confirm"
                            disabled={
                              rechazar.isPending ||
                              aprobar.isPending ||
                              !normalizarMotivoRechazo(dialogoRechazo.motivo)
                            }
                          >
                            {rechazar.isPending ? "Procesando…" : "Confirmar rechazo"}
                          </button>
                        </DialogFooter>
                      </form>
                    </DialogContent>
                  </Dialog>
                </section>
              )}
            </article>
          )}
        </div>
      )}
    </section>
  );
}
