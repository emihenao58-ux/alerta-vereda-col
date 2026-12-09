import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clipboard,
  Clock3,
  FilterX,
  Mail,
  MapPin,
  PauseCircle,
  Phone,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserMinus,
  UserRound,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  analizarReactivacion,
  administradorSinAsignacion,
  construirCoberturaVeredas,
  construirTimelineAdministrativo,
  calcularIndicadoresAdministradores,
  estadoCoberturaLabel,
  filtrarAdministradores,
  filtrarCobertura,
  obtenerAsignacionesDeAdministrador,
  obtenerRelacionesTerritorialesAnomalas,
  obtenerVeredasDisponibles,
  paginarLista,
} from "@/lib/admin-administradores/logic";
import {
  aplicarAccionAdministrativaDemo,
  administradoresDemoHabilitada,
  cargarAdministradoresDemo,
} from "@/lib/admin-administradores/provider";
import type {
  AccionAdministrativa,
  AdministradorVista,
  DatosAdministradores,
  EstadoCuentaAdministrativa,
  FiltroAsignacionAdministrador,
  FiltroCobertura,
  FiltroEstadoAdministrador,
  HitoTimelineAdministrativo,
  OrdenAdministrador,
  OrdenCobertura,
  TipoAccionAdministrativa,
} from "@/lib/admin-administradores/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import "@/components/admin/admin-administradores.css";

const PAGE_SIZE = 6;
const QUERY_KEY = ["m6-administradores"] as const;
const STATUS_LABEL: Record<EstadoCuentaAdministrativa, string> = {
  activo: "Activo",
  suspendido: "Suspendido",
  retirado: "Retirado",
};
const EVENT_LABEL = {
  enviada: "Solicitud enviada",
  revision: "En revisión",
  aprobada: "Solicitud aprobada",
  asignada: "Asignación a vereda",
  reasignada: "Reasignación de vereda",
  suspendida: "Acceso administrativo suspendido",
  reactivada: "Acceso administrativo reactivado",
  retirada: "Acceso administrativo retirado",
} as const;

type TabAdministradores = "administradores" | "cobertura";
type BorradorDialogo = {
  tipo: TipoAccionAdministrativa;
  perfilId: string;
  motivo: string;
  veredaId: string;
};

function fechaLegible(value: string | null | undefined, incluirHora = false): string {
  if (!value) return "No disponible";
  const fecha = new Date(value);
  if (Number.isNaN(fecha.getTime())) return "No disponible";
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    ...(incluirHora ? { timeStyle: "short" as const } : {}),
    timeZone: "America/Bogota",
  }).format(fecha);
}

function nombreVereda(data: DatosAdministradores, id: string | null | undefined): string {
  if (!id) return "Sin asignación territorial";
  return data.veredas.find((vereda) => vereda.id === id)?.nombre ?? "Vereda no encontrada";
}

function descripcionEvento(
  data: DatosAdministradores,
  evento: HitoTimelineAdministrativo,
): string | null {
  if (evento.tipo === "reasignada") {
    const anterior = nombreVereda(data, evento.veredaAnteriorId);
    const nueva = nombreVereda(data, evento.veredaNuevaId ?? evento.veredaId);
    return `${anterior} → ${nueva}`;
  }
  if (evento.tipo === "asignada")
    return nombreVereda(data, evento.veredaNuevaId ?? evento.veredaId);
  if (evento.tipo === "aprobada") {
    return evento.veredaId
      ? `Vereda inicialmente asignada: ${nombreVereda(data, evento.veredaId)}`
      : "Sin asignación territorial inicial.";
  }
  if (evento.tipo === "enviada" || evento.tipo === "revision") return null;
  if (evento.veredaId) return nombreVereda(data, evento.veredaId);
  return null;
}

function textoAccion(tipo: TipoAccionAdministrativa): string {
  switch (tipo) {
    case "suspender":
      return "Suspender administrador";
    case "retirar":
      return "Retirar administrador";
    case "reactivar":
      return "Reactivar administrador";
    case "asignar":
      return "Confirmar asignación";
  }
}

export function AdminAdministradores() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabAdministradores>("administradores");
  const [busqueda, setBusqueda] = useState("");
  const [filtroVereda, setFiltroVereda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoAdministrador>("todos");
  const [filtroAsignacion, setFiltroAsignacion] = useState<FiltroAsignacionAdministrador>("todas");
  const [orden, setOrden] = useState<OrdenAdministrador>("nombre");
  const [pagina, setPagina] = useState(0);
  const [administradorSeleccionadoId, setAdministradorSeleccionadoId] = useState<string | null>(
    null,
  );
  const [dialogo, setDialogo] = useState<BorradorDialogo | null>(null);
  const [busquedaCobertura, setBusquedaCobertura] = useState("");
  const [filtroCobertura, setFiltroCobertura] = useState<FiltroCobertura>("todas");
  const [ordenCobertura, setOrdenCobertura] = useState<OrdenCobertura>("vereda");
  const [paginaCobertura, setPaginaCobertura] = useState(0);
  const [copiado, setCopiado] = useState(false);
  const listaDetalleRef = useRef<HTMLElement>(null);
  const dialogActivadorRef = useRef<HTMLButtonElement | null>(null);
  const focoResultadoAccionRef = useRef(false);
  const pestanasRef = useRef<Array<HTMLButtonElement | null>>([]);
  const demo = administradoresDemoHabilitada;

  const consulta = useQuery({
    queryKey: QUERY_KEY,
    queryFn: cargarAdministradoresDemo,
    enabled: demo,
  });
  const datos = consulta.data;
  const indicadores = useMemo(
    () => (datos ? calcularIndicadoresAdministradores(datos) : null),
    [datos],
  );
  const filtrados = useMemo(
    () =>
      datos
        ? filtrarAdministradores(datos, {
            busqueda,
            veredaId: filtroVereda,
            estado: filtroEstado,
            asignacion: filtroAsignacion,
            orden,
          })
        : [],
    [datos, busqueda, filtroVereda, filtroEstado, filtroAsignacion, orden],
  );
  const paginaActual = paginarLista(filtrados, pagina, PAGE_SIZE);
  const administradorSeleccionado =
    paginaActual.elementos.find((item) => item.id === administradorSeleccionadoId) ??
    paginaActual.elementos[0] ??
    null;
  const cobertura = useMemo(() => (datos ? construirCoberturaVeredas(datos) : []), [datos]);
  const relacionesTerritorialesAnomalas = useMemo(
    () => (datos ? obtenerRelacionesTerritorialesAnomalas(datos) : []),
    [datos],
  );
  const coberturaFiltrada = useMemo(
    () =>
      filtrarCobertura(cobertura, {
        busqueda: busquedaCobertura,
        estado: filtroCobertura,
        orden: ordenCobertura,
      }),
    [cobertura, busquedaCobertura, filtroCobertura, ordenCobertura],
  );
  const coberturaPagina = paginarLista(coberturaFiltrada, paginaCobertura, PAGE_SIZE);
  const accionAdmin = datos?.administradores.find((item) => item.id === dialogo?.perfilId) ?? null;
  const veredasDisponibles =
    datos && accionAdmin ? obtenerVeredasDisponibles(datos, accionAdmin.id) : [];
  const asignacionesSeleccionada =
    datos && administradorSeleccionado
      ? obtenerAsignacionesDeAdministrador(datos, administradorSeleccionado.id)
      : [];
  const asignacionSeleccionada = asignacionesSeleccionada[0] ?? null;
  const verificacionReactivacion =
    datos && administradorSeleccionado
      ? analizarReactivacion(datos, administradorSeleccionado)
      : null;
  const mutacion = useMutation({
    mutationFn: (accion: AccionAdministrativa) => aplicarAccionAdministrativaDemo(accion),
    onSuccess: async (_, accion) => {
      const mensajes: Record<TipoAccionAdministrativa, string> = {
        suspender: "La suspensión DEMO se aplicó solo en memoria.",
        retirar:
          "La retirada DEMO se aplicó solo en memoria; el perfil y su historial se conservaron.",
        reactivar: "La reactivación DEMO se aplicó solo en memoria.",
        asignar: "La asignación territorial DEMO se actualizó solo en memoria.",
      };
      toast.success(`DEMO: ${mensajes[accion.tipo]} No se modificó ningún servicio real.`);
      focoResultadoAccionRef.current = true;
      setDialogo(null);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const limpiarFiltrosAdministradores = () => {
    setBusqueda("");
    setFiltroVereda("");
    setFiltroEstado("todos");
    setFiltroAsignacion("todas");
    setOrden("nombre");
    setPagina(0);
    setAdministradorSeleccionadoId(null);
  };

  const abrirDialogo = (
    tipo: TipoAccionAdministrativa,
    perfilId: string,
    activador: HTMLButtonElement,
  ) => {
    dialogActivadorRef.current = activador;
    focoResultadoAccionRef.current = false;
    setDialogo({ tipo, perfilId, motivo: "", veredaId: "" });
  };

  const seleccionarAdministrador = (item: AdministradorVista) => {
    setAdministradorSeleccionadoId(item.id);
    if (window.matchMedia("(max-width: 900px)").matches) {
      window.requestAnimationFrame(() =>
        listaDetalleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    }
  };

  const cambiarPestanaConTeclado = (event: KeyboardEvent<HTMLButtonElement>, indice: number) => {
    let destino: number | null = null;
    if (event.key === "ArrowRight") destino = (indice + 1) % 2;
    if (event.key === "ArrowLeft") destino = (indice + 1) % 2;
    if (event.key === "Home") destino = 0;
    if (event.key === "End") destino = 1;
    if (destino === null) return;
    event.preventDefault();
    setTab(destino === 0 ? "administradores" : "cobertura");
    pestanasRef.current[destino]?.focus();
  };

  const copiarIdentificador = async () => {
    if (!administradorSeleccionado) return;
    try {
      await navigator.clipboard.writeText(administradorSeleccionado.id);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1600);
    } catch {
      toast.error(
        "No se pudo copiar el identificador. Puedes seleccionarlo y copiarlo manualmente.",
      );
    }
  };

  const confirmarAccion = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialogo || !demo || !dialogo.motivo.trim() || mutacion.isPending) return;
    const base = {
      perfilId: dialogo.perfilId,
      motivo: dialogo.motivo.trim(),
      fecha: new Date().toISOString(),
    };
    if (dialogo.tipo === "asignar") {
      if (!dialogo.veredaId) return;
      mutacion.mutate({ ...base, tipo: "asignar", veredaId: dialogo.veredaId });
      return;
    }
    mutacion.mutate({ ...base, tipo: dialogo.tipo });
  };

  const cambiarCoberturaATabla = (perfilId: string) => {
    const listaOrdenada = datos
      ? filtrarAdministradores(datos, {
          busqueda: "",
          veredaId: "",
          estado: "todos",
          asignacion: "todas",
          orden,
        })
      : [];
    const indiceAdministrador = listaOrdenada.findIndex((item) => item.id === perfilId);
    setTab("administradores");
    setBusqueda("");
    setFiltroEstado("todos");
    setFiltroVereda("");
    setFiltroAsignacion("todas");
    setPagina(indiceAdministrador < 0 ? 0 : Math.floor(indiceAdministrador / PAGE_SIZE));
    setAdministradorSeleccionadoId(perfilId);
  };

  const demoState = !demo
    ? "fuera-demo"
    : consulta.isError
      ? "error"
      : consulta.isLoading
        ? "cargando"
        : "lista";

  return (
    <section className="admin-administradores" aria-labelledby="admin-administradores-title">
      <header className="admin-administradores-heading">
        <div className="admin-administradores-heading-icon" aria-hidden="true">
          <UsersRound size={25} />
        </div>
        <div>
          <h1 id="admin-administradores-title">Administradores de vereda</h1>
          <p>Gestiona los administradores, sus asignaciones y la cobertura de las veredas.</p>
        </div>
      </header>

      {demo && (
        <div className="admin-administradores-demo-banner" role="note">
          <ShieldAlert size={19} aria-hidden="true" />
          <p>
            <strong>DEMO aislada · identidades y datos ficticios.</strong> Las acciones solo
            modifican el modelo sintético en memoria; no se conecta a Supabase ni a servicios
            reales.
          </p>
        </div>
      )}

      <div
        className="admin-administradores-tabs"
        role="tablist"
        aria-label="Secciones de administración"
      >
        <button
          ref={(element) => {
            pestanasRef.current[0] = element;
          }}
          type="button"
          role="tab"
          id="admin-administradores-tab-lista"
          aria-selected={tab === "administradores"}
          aria-controls="admin-administradores-panel-lista"
          tabIndex={tab === "administradores" ? 0 : -1}
          className={tab === "administradores" ? "is-active" : ""}
          onClick={() => setTab("administradores")}
          onKeyDown={(event) => cambiarPestanaConTeclado(event, 0)}
        >
          <UsersRound size={17} aria-hidden="true" /> Administradores
        </button>
        <button
          ref={(element) => {
            pestanasRef.current[1] = element;
          }}
          type="button"
          role="tab"
          id="admin-administradores-tab-cobertura"
          aria-selected={tab === "cobertura"}
          aria-controls="admin-administradores-panel-cobertura"
          tabIndex={tab === "cobertura" ? 0 : -1}
          className={tab === "cobertura" ? "is-active" : ""}
          onClick={() => setTab("cobertura")}
          onKeyDown={(event) => cambiarPestanaConTeclado(event, 1)}
        >
          <MapPin size={17} aria-hidden="true" /> Cobertura de veredas
        </button>
      </div>

      {!demo && (
        <div className="admin-administradores-state" role="status">
          <ShieldAlert size={27} aria-hidden="true" />
          <h2>Vista disponible en DEMO aislada</h2>
          <p>
            No se muestran cifras sintéticas fuera del preview DEMO y las operaciones
            administrativas permanecen deshabilitadas hasta que sus contratos backend sean aprobados
            y verificados.
          </p>
        </div>
      )}
      {demo && demoState === "cargando" && (
        <div className="admin-administradores-state" role="status" aria-live="polite">
          <span className="admin-administradores-spinner" aria-hidden="true" />
          <p>Cargando identidades sintéticas…</p>
        </div>
      )}
      {demo && demoState === "error" && (
        <div className="admin-administradores-state is-error" role="alert">
          <AlertCircle size={27} aria-hidden="true" />
          <h2>No fue posible cargar los datos DEMO</h2>
          <p>No se realizaron cambios. Puedes volver a intentar la carga aislada.</p>
          <button
            type="button"
            onClick={() => void consulta.refetch()}
            disabled={consulta.isFetching}
          >
            {consulta.isFetching ? "Reintentando…" : "Reintentar"}
          </button>
        </div>
      )}

      {demo && datos && indicadores && tab === "administradores" && (
        <div
          id="admin-administradores-panel-lista"
          role="tabpanel"
          aria-labelledby="admin-administradores-tab-lista"
          tabIndex={0}
          className="admin-administradores-tabpanel"
        >
          <div
            className="admin-administradores-metrics"
            aria-label="Indicadores de administradores"
          >
            <Metric
              icon={<UsersRound size={19} />}
              label="Administradores activos"
              value={indicadores.activas}
              tone="active"
            />
            <Metric
              icon={<PauseCircle size={19} />}
              label="Administradores suspendidos"
              value={indicadores.suspendidas}
              tone="suspended"
            />
            <Metric
              icon={<AlertTriangle size={19} />}
              label="Administradores sin asignación"
              value={indicadores.sinAsignacion}
              tone="review"
            />
            <Metric
              icon={<MapPin size={19} />}
              label="Veredas sin administrador activo"
              value={indicadores.veredasSinCoberturaActiva}
              tone="vacant"
            />
          </div>

          <section
            className="admin-administradores-filters"
            aria-label="Búsqueda y filtros de administradores"
          >
            <label className="admin-administradores-search" htmlFor="admin-administradores-search">
              <span>Buscar por nombre, correo o vereda</span>
              <span className="admin-administradores-input-wrap">
                <Search size={17} aria-hidden="true" />
                <input
                  id="admin-administradores-search"
                  type="search"
                  value={busqueda}
                  placeholder="Escribe para buscar…"
                  autoComplete="off"
                  onChange={(event) => {
                    setBusqueda(event.currentTarget.value);
                    setPagina(0);
                    setAdministradorSeleccionadoId(null);
                  }}
                />
              </span>
            </label>
            <label htmlFor="admin-administradores-filter-village">
              <span>Vereda</span>
              <select
                id="admin-administradores-filter-village"
                value={filtroVereda}
                onChange={(event) => {
                  setFiltroVereda(event.currentTarget.value);
                  setPagina(0);
                  setAdministradorSeleccionadoId(null);
                }}
              >
                <option value="">Todas las veredas</option>
                {datos.veredas
                  .filter((vereda) => vereda.activa)
                  .map((vereda) => (
                    <option key={vereda.id} value={vereda.id}>
                      {vereda.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <label htmlFor="admin-administradores-filter-status">
              <span>Estado administrativo</span>
              <select
                id="admin-administradores-filter-status"
                value={filtroEstado}
                onChange={(event) => {
                  setFiltroEstado(event.currentTarget.value as FiltroEstadoAdministrador);
                  setPagina(0);
                  setAdministradorSeleccionadoId(null);
                }}
              >
                <option value="todos">Todos los estados</option>
                <option value="activo">Activo</option>
                <option value="suspendido">Suspendido</option>
                <option value="retirado">Retirado</option>
              </select>
            </label>
            <label htmlFor="admin-administradores-filter-assignment">
              <span>Asignación territorial</span>
              <select
                id="admin-administradores-filter-assignment"
                value={filtroAsignacion}
                onChange={(event) => {
                  setFiltroAsignacion(event.currentTarget.value as FiltroAsignacionAdministrador);
                  setPagina(0);
                  setAdministradorSeleccionadoId(null);
                }}
              >
                <option value="todas">Con y sin asignación</option>
                <option value="con-asignacion">Con asignación vigente</option>
                <option value="sin-asignacion">Sin asignación</option>
              </select>
            </label>
            <label htmlFor="admin-administradores-sort">
              <span>Ordenar por</span>
              <select
                id="admin-administradores-sort"
                value={orden}
                onChange={(event) => {
                  setOrden(event.currentTarget.value as OrdenAdministrador);
                  setPagina(0);
                  setAdministradorSeleccionadoId(null);
                }}
              >
                <option value="nombre">Nombre A–Z</option>
                <option value="asignacion-reciente">Asignación más reciente</option>
                <option value="estado">Estado administrativo</option>
              </select>
            </label>
            <button
              type="button"
              className="admin-administradores-clear"
              onClick={limpiarFiltrosAdministradores}
              disabled={
                !busqueda &&
                !filtroVereda &&
                filtroEstado === "todos" &&
                filtroAsignacion === "todas" &&
                orden === "nombre"
              }
            >
              <FilterX size={16} aria-hidden="true" /> Limpiar filtros
            </button>
          </section>

          {filtrados.length === 0 ? (
            <div className="admin-administradores-state" role="status">
              <UsersRound size={27} aria-hidden="true" />
              <h2>
                {datos.administradores.length ? "No hay resultados" : "No hay administradores DEMO"}
              </h2>
              <p>
                {datos.administradores.length
                  ? "Prueba otros criterios o limpia los filtros."
                  : "Los perfiles aprobados de prueba aparecerán aquí."}
              </p>
              {(busqueda ||
                filtroVereda ||
                filtroEstado !== "todos" ||
                filtroAsignacion !== "todas") && (
                <button type="button" onClick={limpiarFiltrosAdministradores}>
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="admin-administradores-workspace">
              <section
                className="admin-administradores-list-panel"
                aria-labelledby="admin-administradores-list-title"
              >
                <header className="admin-administradores-panel-heading">
                  <div>
                    <h2 id="admin-administradores-list-title">Lista de administradores</h2>
                    <p aria-live="polite">
                      {filtrados.length} {filtrados.length === 1 ? "resultado" : "resultados"}
                    </p>
                  </div>
                </header>
                <ul className="admin-administradores-list">
                  {paginaActual.elementos.map((item) => {
                    const selected = administradorSeleccionado?.id === item.id;
                    const asignaciones = obtenerAsignacionesDeAdministrador(datos, item.id);
                    const villageName = asignaciones.length
                      ? asignaciones
                          .map((asignacion) => nombreVereda(datos, asignacion.veredaId))
                          .join(", ")
                      : "Sin asignación territorial";
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`admin-administradores-list-item${selected ? " is-selected" : ""}`}
                          aria-pressed={selected}
                          onClick={() => seleccionarAdministrador(item)}
                        >
                          <span className="admin-administradores-list-avatar" aria-hidden="true">
                            <UserRound size={20} />
                          </span>
                          <span className="admin-administradores-list-copy">
                            <span className="admin-administradores-list-name">{item.nombre}</span>
                            <span className="admin-administradores-list-village">
                              <MapPin size={14} aria-hidden="true" />
                              {villageName}
                            </span>
                            <span className={`admin-administradores-status is-${item.estado}`}>
                              {STATUS_LABEL[item.estado]}
                            </span>
                          </span>
                          <span className="admin-administradores-list-date">
                            {asignaciones[0] ? fechaLegible(asignaciones[0].vigenteDesde) : "—"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <nav
                  className="admin-administradores-pagination"
                  aria-label="Paginación de administradores"
                >
                  <span>
                    Mostrando {paginaActual.desde}–{paginaActual.hasta} de {paginaActual.total}
                  </span>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setPagina((actual) => Math.max(0, actual - 1));
                        setAdministradorSeleccionadoId(null);
                      }}
                      disabled={paginaActual.pagina === 0}
                      aria-label="Página anterior"
                    >
                      Anterior
                    </button>
                    <span aria-current="page">
                      {paginaActual.pagina + 1} / {paginaActual.paginas}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPagina((actual) => Math.min(paginaActual.paginas - 1, actual + 1));
                        setAdministradorSeleccionadoId(null);
                      }}
                      disabled={paginaActual.pagina >= paginaActual.paginas - 1}
                      aria-label="Página siguiente"
                    >
                      Siguiente
                    </button>
                  </div>
                </nav>
              </section>

              {administradorSeleccionado && (
                <article
                  className="admin-administradores-detail-panel"
                  aria-labelledby="admin-administradores-detail-title"
                  ref={listaDetalleRef}
                  tabIndex={-1}
                >
                  <header className="admin-administradores-detail-heading">
                    <span className="admin-administradores-detail-avatar" aria-hidden="true">
                      <UserRound size={27} />
                    </span>
                    <div className="admin-administradores-detail-title-wrap">
                      <p className="admin-administradores-detail-kicker">Administrador de vereda</p>
                      <h2 id="admin-administradores-detail-title">
                        {administradorSeleccionado.nombre}
                      </h2>
                    </div>
                    <span
                      className={`admin-administradores-status is-${administradorSeleccionado.estado}`}
                    >
                      {STATUS_LABEL[administradorSeleccionado.estado]}
                    </span>
                  </header>

                  <section
                    className="admin-administradores-detail-section"
                    aria-labelledby="admin-administradores-identity-title"
                  >
                    <h3 id="admin-administradores-identity-title">Identidad y contacto</h3>
                    <div className="admin-administradores-contact-grid">
                      <DetailField
                        icon={<Activity size={15} />}
                        label="Cargo o función comunitaria"
                        value={
                          administradorSeleccionado.cargoComunitario ||
                          "No disponible en el registro actual"
                        }
                      />
                      <DetailField
                        icon={<Mail size={15} />}
                        label="Correo electrónico"
                        value={
                          administradorSeleccionado.correo || "No disponible en el registro actual"
                        }
                      />
                      <DetailField
                        icon={<Phone size={15} />}
                        label="Teléfono de contacto"
                        value={
                          administradorSeleccionado.telefono ||
                          "No disponible en el registro actual"
                        }
                      />
                      <DetailField
                        icon={<ShieldCheck size={15} />}
                        label="Estado de la cuenta administrativa"
                        value={STATUS_LABEL[administradorSeleccionado.estado]}
                      />
                    </div>
                    <p className="admin-administradores-role-note">
                      El cargo comunitario es informativo y no concede permisos por sí mismo.
                    </p>
                  </section>

                  <section
                    className="admin-administradores-detail-section"
                    aria-labelledby="admin-administradores-assignment-title"
                  >
                    <h3 id="admin-administradores-assignment-title">Información administrativa</h3>
                    <div className="admin-administradores-contact-grid">
                      <DetailField
                        icon={<MapPin size={15} />}
                        label="Vereda actualmente asignada"
                        value={
                          asignacionesSeleccionada.length
                            ? asignacionesSeleccionada
                                .map((item) => nombreVereda(datos, item.veredaId))
                                .join(", ")
                            : "Sin asignación vigente · requiere revisión"
                        }
                      />
                      <DetailField
                        icon={<CalendarDays size={15} />}
                        label="Fecha de asignación"
                        value={
                          asignacionSeleccionada
                            ? fechaLegible(asignacionSeleccionada.vigenteDesde, true)
                            : "No disponible"
                        }
                      />
                      <DetailField
                        icon={<Clock3 size={15} />}
                        label="Estado de la asignación"
                        value={
                          asignacionSeleccionada
                            ? administradorSeleccionado.estado === "suspendido"
                              ? "Vigente, pero la cuenta está suspendida; no genera cobertura activa"
                              : "Vigente"
                            : "No existe asignación territorial vigente"
                        }
                      />
                    </div>
                    {administradorSinAsignacion(datos, administradorSeleccionado) && (
                      <p className="admin-administradores-review-note" role="status">
                        <AlertTriangle size={16} aria-hidden="true" /> Esta persona fue aprobada,
                        pero no tiene asignación territorial vigente. Requiere revisión.
                      </p>
                    )}
                    {asignacionesSeleccionada.length > 1 && (
                      <p className="admin-administradores-review-note" role="alert">
                        <AlertTriangle size={16} aria-hidden="true" /> El modelo DEMO contiene
                        varias asignaciones vigentes para esta cuenta. No se permiten nuevas
                        acciones de asignación hasta revisarlo.
                      </p>
                    )}
                  </section>

                  <section
                    className="admin-administradores-activity-section"
                    aria-labelledby="admin-administradores-activity-title"
                  >
                    <h3 id="admin-administradores-activity-title">Actividad administrativa</h3>
                    <div className="admin-administradores-activity-grid">
                      <ActivityField
                        label="Última actividad"
                        value={fechaLegible(administradorSeleccionado.ultimaActividad, true)}
                      />
                      <ActivityField
                        label="Reportes gestionados"
                        value={
                          administradorSeleccionado.reportesGestionados === null
                            ? "No disponible"
                            : String(administradorSeleccionado.reportesGestionados)
                        }
                      />
                      <ActivityField
                        label="Avisos publicados"
                        value={
                          administradorSeleccionado.avisosPublicados === null
                            ? "No disponible"
                            : String(administradorSeleccionado.avisosPublicados)
                        }
                      />
                    </div>
                    <p className="admin-administradores-data-note">
                      Actividad ilustrativa sintética; el sistema actual no dispone de estadísticas
                      administrativas persistentes para esta vista.
                    </p>
                  </section>

                  <section
                    className="admin-administradores-timeline-section"
                    aria-labelledby="admin-administradores-timeline-title"
                  >
                    <h3 id="admin-administradores-timeline-title">Historial administrativo</h3>
                    <ol className="admin-administradores-timeline">
                      {construirTimelineAdministrativo(administradorSeleccionado).map((evento) => (
                        <li key={evento.id} className={`is-${evento.tipo}`}>
                          <span
                            className="admin-administradores-timeline-marker"
                            aria-hidden="true"
                          >
                            {evento.tipo === "aprobada" ||
                            evento.tipo === "enviada" ||
                            evento.tipo === "revision" ||
                            evento.tipo === "asignada" ||
                            evento.tipo === "reactivada" ? (
                              <Check size={14} />
                            ) : evento.tipo === "reasignada" ? (
                              <ArrowLeftRight size={14} />
                            ) : evento.tipo === "suspendida" ? (
                              <PauseCircle size={14} />
                            ) : (
                              <UserMinus size={14} />
                            )}
                          </span>
                          <div>
                            <strong>{EVENT_LABEL[evento.tipo]}</strong>
                            {evento.fecha && (
                              <time dateTime={evento.fecha}>
                                {fechaLegible(evento.fecha, true)}
                              </time>
                            )}
                            {descripcionEvento(datos, evento) && (
                              <p>{descripcionEvento(datos, evento)}</p>
                            )}
                            {evento.motivo && <p>Motivo: {evento.motivo}</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>

                  <details className="admin-administradores-technical">
                    <summary>Identificación técnica</summary>
                    <div>
                      <strong>ID de perfil</strong>
                      <p>
                        Código interno que permite identificar esta cuenta dentro de AlertaVereda.
                      </p>
                      <code>{administradorSeleccionado.id}</code>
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

                  <section
                    className="admin-administradores-actions"
                    aria-label="Acciones de gestión DEMO"
                  >
                    <h3>Gestión administrativa</h3>
                    {administradorSeleccionado.estado === "activo" && (
                      <button
                        type="button"
                        className="admin-administradores-action-secondary"
                        onClick={(event) =>
                          abrirDialogo(
                            "suspender",
                            administradorSeleccionado.id,
                            event.currentTarget,
                          )
                        }
                      >
                        <PauseCircle size={16} aria-hidden="true" /> Suspender
                      </button>
                    )}
                    {administradorSeleccionado.estado === "suspendido" && (
                      <>
                        <button
                          type="button"
                          className="admin-administradores-action-secondary"
                          disabled={!verificacionReactivacion?.permitida}
                          title={verificacionReactivacion?.motivo ?? undefined}
                          onClick={(event) =>
                            abrirDialogo(
                              "reactivar",
                              administradorSeleccionado.id,
                              event.currentTarget,
                            )
                          }
                        >
                          <RotateCcw size={16} aria-hidden="true" /> Reactivar
                        </button>
                        {!verificacionReactivacion?.permitida && (
                          <p className="admin-administradores-blocked-note" role="alert">
                            <AlertTriangle size={16} aria-hidden="true" />{" "}
                            {verificacionReactivacion?.motivo}
                          </p>
                        )}
                      </>
                    )}
                    {administradorSeleccionado.estado !== "retirado" && (
                      <>
                        <button
                          type="button"
                          className="admin-administradores-action-assign"
                          disabled={asignacionesSeleccionada.length > 1}
                          title={
                            asignacionesSeleccionada.length > 1
                              ? "Esta cuenta tiene varias asignaciones vigentes y requiere revisión."
                              : undefined
                          }
                          onClick={(event) =>
                            abrirDialogo(
                              "asignar",
                              administradorSeleccionado.id,
                              event.currentTarget,
                            )
                          }
                        >
                          <MapPin size={16} aria-hidden="true" />{" "}
                          {asignacionSeleccionada ? "Reasignar vereda" : "Asignar vereda"}
                        </button>
                        <button
                          type="button"
                          className="admin-administradores-action-danger"
                          onClick={(event) =>
                            abrirDialogo(
                              "retirar",
                              administradorSeleccionado.id,
                              event.currentTarget,
                            )
                          }
                        >
                          <UserMinus size={16} aria-hidden="true" /> Retirar administrador
                        </button>
                      </>
                    )}
                    {administradorSeleccionado.estado === "retirado" && (
                      <p className="admin-administradores-empty-inline">
                        El acceso fue retirado. El perfil y el historial se conservan; una
                        reincorporación requeriría una nueva decisión.
                      </p>
                    )}
                    {!demo && (
                      <p className="admin-administradores-data-note">
                        Acciones reales deshabilitadas hasta aprobación y verificación de contratos
                        backend.
                      </p>
                    )}
                  </section>
                </article>
              )}
            </div>
          )}
        </div>
      )}

      {demo && datos && indicadores && tab === "cobertura" && (
        <div
          id="admin-administradores-panel-cobertura"
          role="tabpanel"
          aria-labelledby="admin-administradores-tab-cobertura"
          tabIndex={0}
          className="admin-administradores-tabpanel"
        >
          <div
            className="admin-administradores-metrics admin-administradores-coverage-metrics"
            aria-label="Indicadores de cobertura territorial"
          >
            <Metric
              icon={<MapPin size={19} />}
              label="Total de veredas elegibles"
              value={indicadores.totalVeredas}
              tone="neutral"
            />
            <Metric
              icon={<ShieldCheck size={19} />}
              label="Veredas con administrador activo"
              value={indicadores.veredasCubiertas}
              tone="active"
            />
            <Metric
              icon={<AlertTriangle size={19} />}
              label="Veredas sin cobertura activa"
              value={indicadores.veredasSinCoberturaActiva}
              tone="review"
            />
            <Metric
              icon={<Activity size={19} />}
              label="Cobertura administrativa"
              value={`${indicadores.porcentajeCobertura.toFixed(1)}%`}
              tone="active"
            />
          </div>
          {relacionesTerritorialesAnomalas.length > 0 && (
            <aside
              className="admin-administradores-coverage-anomalies"
              role="status"
              aria-live="polite"
              aria-label="Relaciones territoriales fuera del catálogo activo"
            >
              <p>
                <AlertTriangle size={16} aria-hidden="true" /> Se encontraron{" "}
                {relacionesTerritorialesAnomalas.length} relaciones vigentes vinculadas a veredas
                inactivas o ausentes del catálogo. No se incluyen en el total ni en el cálculo de
                cobertura.
              </p>
              <ul>
                {relacionesTerritorialesAnomalas.map((relacion) => (
                  <li key={relacion.asignacionId}>
                    {relacion.administradorNombre ?? `Perfil no localizado (${relacion.perfilId})`}
                    {" · "}
                    {relacion.tipo === "vereda-inactiva"
                      ? `Vereda inactiva: ${relacion.veredaNombre}`
                      : `Vereda no catalogada: ${relacion.veredaId}`}
                  </li>
                ))}
              </ul>
            </aside>
          )}
          <section
            className="admin-administradores-filters admin-administradores-coverage-filters"
            aria-label="Búsqueda y filtros de cobertura"
          >
            <label className="admin-administradores-search" htmlFor="admin-cobertura-search">
              <span>Buscar vereda</span>
              <span className="admin-administradores-input-wrap">
                <Search size={17} aria-hidden="true" />
                <input
                  id="admin-cobertura-search"
                  type="search"
                  value={busquedaCobertura}
                  placeholder="Nombre de vereda…"
                  onChange={(event) => {
                    setBusquedaCobertura(event.currentTarget.value);
                    setPaginaCobertura(0);
                  }}
                />
              </span>
            </label>
            <label htmlFor="admin-cobertura-filter-status">
              <span>Situación de cobertura</span>
              <select
                id="admin-cobertura-filter-status"
                value={filtroCobertura}
                onChange={(event) => {
                  setFiltroCobertura(event.currentTarget.value as FiltroCobertura);
                  setPaginaCobertura(0);
                }}
              >
                <option value="todas">Todas las situaciones</option>
                <option value="cubierta">Cubierta</option>
                <option value="suspendida">Asignación suspendida</option>
                <option value="vacante">Vacante</option>
                <option value="inconsistente">Requiere revisión</option>
              </select>
            </label>
            <label htmlFor="admin-cobertura-sort">
              <span>Ordenar por</span>
              <select
                id="admin-cobertura-sort"
                value={ordenCobertura}
                onChange={(event) => {
                  setOrdenCobertura(event.currentTarget.value as OrdenCobertura);
                  setPaginaCobertura(0);
                }}
              >
                <option value="vereda">Nombre de vereda</option>
                <option value="situacion">Situación administrativa</option>
              </select>
            </label>
            <button
              type="button"
              className="admin-administradores-clear"
              disabled={
                !busquedaCobertura && filtroCobertura === "todas" && ordenCobertura === "vereda"
              }
              onClick={() => {
                setBusquedaCobertura("");
                setFiltroCobertura("todas");
                setOrdenCobertura("vereda");
                setPaginaCobertura(0);
              }}
            >
              <FilterX size={16} aria-hidden="true" /> Limpiar filtros
            </button>
          </section>
          {coberturaFiltrada.length === 0 ? (
            <div className="admin-administradores-state" role="status">
              <MapPin size={27} aria-hidden="true" />
              <h2>No hay veredas para mostrar</h2>
              <p>Prueba otros criterios de búsqueda o filtros.</p>
            </div>
          ) : (
            <section
              className="admin-administradores-coverage-panel"
              aria-labelledby="admin-cobertura-list-title"
            >
              <header className="admin-administradores-panel-heading">
                <div>
                  <h2 id="admin-cobertura-list-title">Situación territorial</h2>
                  <p aria-live="polite">
                    {coberturaFiltrada.length}{" "}
                    {coberturaFiltrada.length === 1 ? "vereda" : "veredas"} · conteo calculado sobre
                    el catálogo DEMO completo
                  </p>
                </div>
              </header>
              <ul className="admin-administradores-coverage-list">
                {coberturaPagina.elementos.map((item) => (
                  <li
                    key={item.vereda.id}
                    className={`admin-administradores-coverage-item is-${item.estado}`}
                  >
                    <div className="admin-administradores-coverage-main">
                      <span className="admin-administradores-coverage-icon" aria-hidden="true">
                        <MapPin size={19} />
                      </span>
                      <div className="admin-administradores-coverage-copy">
                        <h3>{item.vereda.nombre}</h3>
                        <span className={`admin-administradores-coverage-status is-${item.estado}`}>
                          {estadoCoberturaLabel(item.estado)}
                        </span>
                      </div>
                    </div>
                    <div className="admin-administradores-coverage-details">
                      {item.administradorActivo && (
                        <CoveragePerson
                          label="Administrador activo"
                          person={item.administradorActivo}
                          onOpen={() => cambiarCoberturaATabla(item.administradorActivo!.id)}
                        />
                      )}
                      {item.estado === "inconsistente"
                        ? item.administradoresRelacionados.map((person) => (
                            <CoveragePerson
                              key={person.id}
                              label={`Asociación relacionada · ${STATUS_LABEL[person.estado].toLowerCase()}`}
                              person={person}
                              onOpen={() => cambiarCoberturaATabla(person.id)}
                            />
                          ))
                        : item.administradoresSuspendidos.map((person) => (
                            <CoveragePerson
                              key={person.id}
                              label="Asociación suspendida"
                              person={person}
                              onOpen={() => cambiarCoberturaATabla(person.id)}
                            />
                          ))}
                      {item.estado === "vacante" && (
                        <p className="admin-administradores-coverage-note">
                          No hay una asignación territorial vigente.
                        </p>
                      )}
                      {item.estado === "suspendida" && (
                        <p className="admin-administradores-coverage-note">
                          La asociación territorial continúa vigente, pero la cuenta está
                          suspendida. No se considera cobertura activa ni se libera automáticamente.
                        </p>
                      )}
                      {item.estado === "inconsistente" && (
                        <p className="admin-administradores-coverage-note is-alert">
                          <AlertTriangle size={15} aria-hidden="true" />{" "}
                          {item.detalleInconsistencia} No se contabiliza como cobertura efectiva
                          hasta revisar la asociación.
                        </p>
                      )}
                      {item.solicitudesPendientes > 0 && (
                        <p className="admin-administradores-pending-note">
                          {item.solicitudesPendientes}{" "}
                          {item.solicitudesPendientes === 1
                            ? "solicitud pendiente"
                            : "solicitudes pendientes"}{" "}
                          · no constituye asignación ni cobertura
                        </p>
                      )}
                    </div>
                    <div
                      className="admin-administradores-coverage-effective"
                      aria-label={
                        item.estado === "cubierta" ? "Cobertura efectiva" : "Sin cobertura efectiva"
                      }
                    >
                      {item.estado === "cubierta" ? (
                        <>
                          <CheckCircle2 size={17} aria-hidden="true" /> Cobertura activa
                        </>
                      ) : (
                        <>
                          <AlertCircle size={17} aria-hidden="true" /> Sin cobertura activa
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <nav
                className="admin-administradores-pagination"
                aria-label="Paginación de cobertura territorial"
              >
                <span>
                  Mostrando {coberturaPagina.desde}–{coberturaPagina.hasta} de{" "}
                  {coberturaPagina.total}
                </span>
                <div>
                  <button
                    type="button"
                    onClick={() => setPaginaCobertura((actual) => Math.max(0, actual - 1))}
                    disabled={coberturaPagina.pagina === 0}
                    aria-label="Página anterior"
                  >
                    Anterior
                  </button>
                  <span aria-current="page">
                    {coberturaPagina.pagina + 1} / {coberturaPagina.paginas}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPaginaCobertura((actual) =>
                        Math.min(coberturaPagina.paginas - 1, actual + 1),
                      )
                    }
                    disabled={coberturaPagina.pagina >= coberturaPagina.paginas - 1}
                    aria-label="Página siguiente"
                  >
                    Siguiente
                  </button>
                </div>
              </nav>
            </section>
          )}
        </div>
      )}

      <Dialog
        open={Boolean(dialogo)}
        onOpenChange={(open) => {
          if (!open && !mutacion.isPending) setDialogo(null);
        }}
      >
        <DialogContent
          className="admin-administradores-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const activador = dialogActivadorRef.current;
            const destino = focoResultadoAccionRef.current
              ? listaDetalleRef.current
              : activador?.isConnected && !activador.disabled
                ? activador
                : listaDetalleRef.current;
            destino?.focus();
            focoResultadoAccionRef.current = false;
            dialogActivadorRef.current = null;
          }}
        >
          <DialogHeader className="admin-administradores-dialog-header">
            <DialogTitle>
              {dialogo ? textoAccion(dialogo.tipo) : "Acción administrativa"}
            </DialogTitle>
            <DialogDescription>
              {dialogo?.tipo === "suspender" &&
                "La persona perderá temporalmente el acceso administrativo. Su asignación territorial no se libera automáticamente."}
              {dialogo?.tipo === "retirar" &&
                "Finalizará el acceso administrativo y se cerrará la asignación vigente. El perfil y su historial se conservarán; no se eliminarán datos personales."}
              {dialogo?.tipo === "reactivar" &&
                "Se reactivará el acceso solo en el modelo DEMO, si la asignación anterior continúa disponible. No se modificarán permisos reales."}
              {dialogo?.tipo === "asignar" &&
                "Selecciona explícitamente una vereda disponible. Si se trata de una reasignación, la relación anterior quedará en el historial."}
            </DialogDescription>
          </DialogHeader>
          {dialogo && accionAdmin && (
            <form className="admin-administradores-dialog-form" onSubmit={confirmarAccion}>
              <p className="admin-administradores-dialog-person">
                {accionAdmin.nombre} · {STATUS_LABEL[accionAdmin.estado]}
              </p>
              {dialogo.tipo === "asignar" && (
                <label htmlFor="admin-administradores-dialog-village">
                  Vereda disponible (DEMO)
                  <select
                    id="admin-administradores-dialog-village"
                    value={dialogo.veredaId}
                    required
                    onChange={(event) => {
                      const veredaId = event.currentTarget.value;
                      setDialogo((actual) => (actual ? { ...actual, veredaId } : actual));
                    }}
                  >
                    <option value="">Selecciona una vereda disponible</option>
                    {veredasDisponibles.map((vereda) => (
                      <option key={vereda.id} value={vereda.id}>
                        {vereda.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {dialogo.tipo === "asignar" && veredasDisponibles.length === 0 && (
                <p className="admin-administradores-blocked-note" role="alert">
                  No hay veredas disponibles en este escenario. No se sustituirá ni reasignará a
                  otra persona automáticamente.
                </p>
              )}
              <label htmlFor="admin-administradores-dialog-reason">
                Motivo (obligatorio)
                <textarea
                  id="admin-administradores-dialog-reason"
                  rows={4}
                  required
                  autoFocus
                  value={dialogo.motivo}
                  placeholder="Explica brevemente la decisión administrativa…"
                  onChange={(event) => {
                    const motivo = event.currentTarget.value;
                    setDialogo((actual) => (actual ? { ...actual, motivo } : actual));
                  }}
                />
              </label>
              <DialogFooter className="admin-administradores-dialog-footer">
                <button
                  type="button"
                  className="admin-administradores-dialog-cancel"
                  disabled={mutacion.isPending}
                  onClick={() => setDialogo(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={
                    dialogo.tipo === "retirar"
                      ? "admin-administradores-dialog-confirm is-danger"
                      : "admin-administradores-dialog-confirm"
                  }
                  disabled={
                    mutacion.isPending ||
                    !dialogo.motivo.trim() ||
                    (dialogo.tipo === "asignar" &&
                      (!dialogo.veredaId || veredasDisponibles.length === 0))
                  }
                >
                  {mutacion.isPending
                    ? "Procesando DEMO…"
                    : `Confirmar ${dialogo.tipo === "suspender" ? "suspensión" : dialogo.tipo === "retirar" ? "retirada" : dialogo.tipo === "reactivar" ? "reactivación" : "asignación"}`}
                </button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Metric({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  tone: "active" | "suspended" | "review" | "vacant" | "neutral";
}) {
  return (
    <article className="admin-administradores-metric">
      <span className={`admin-administradores-metric-icon is-${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function DetailField({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="admin-administradores-detail-field">
      <dt>
        {icon}
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

function ActivityField({ label, value }: { label: string; value: string }) {
  return (
    <div className="admin-administradores-activity-field">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function CoveragePerson({
  label,
  person,
  onOpen,
}: {
  label: string;
  person: AdministradorVista;
  onOpen: () => void;
}) {
  return (
    <div className="admin-administradores-coverage-person">
      <span>
        <small>{label}</small>
        <strong>{person.nombre}</strong>
        <em className={`admin-administradores-status is-${person.estado}`}>
          {STATUS_LABEL[person.estado]}
        </em>
      </span>
      <button type="button" onClick={onOpen}>
        Ver detalle
      </button>
    </div>
  );
}
