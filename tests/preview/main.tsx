import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  PublicacionDetalleAcciones,
  ReportePendienteAcciones,
} from "@/components/admin/reporte-detalle-acciones";
import { ReporteDetalleCompartido } from "@/components/reportes/reporte-detalle-compartido";
import { CATEGORIAS } from "@/lib/reportar/catalogo";
import type { ReporteCategoria } from "@/lib/reportar/types";
import type { MiVeredaCategoria } from "@/lib/mi-vereda-cartelera";
import {
  AFECTACIONES_PREVIEW,
  ESTADOS_SERVICIO_PREVIEW,
  ESTADOS_VIA_PREVIEW,
  OPCIONES_ESPECIALES_AFECTACIONES_PREVIEW,
  type AfectacionPreview,
  type EstadoAfectacionesEspecialesPreview,
  type EstadoServicioPreview,
  type EstadoViaPreview,
} from "@/lib/reporte-presentacion-preview";
import { ETIQUETAS_ESTADO_PUBLICO, type EstadoPublico } from "@/lib/reportes-publicos";
import {
  AV_PREVIEW_ONLY_MARKER,
  evidenciasPreview,
  fixtureLocal,
  fixturePublicacionCerrada,
  fixturePublica,
  fixturesServiciosPublicos,
  fixtureSuperadmin,
  fixtureSuperadminRechazado,
} from "./fixtures";
import { installPreviewIsolationGuard } from "./isolation-guard";
import "../../src/styles.css";
import "./preview.css";

installPreviewIsolationGuard();

declare global {
  interface Window {
    __AV_PREVIEW_ISOLATION__?: {
      externalAttempts: string[];
      cspViolations: string[];
      supabaseCalls: number;
    };
  }
}

type PreviewContext = "publico" | "superadmin" | "local";
type PreviewAdminScenario =
  | "reporte-pendiente"
  | "reporte-rechazado"
  | "publicacion-activa"
  | "publicacion-en-atencion"
  | "publicacion-solucionada"
  | "publicacion-cerrada-sin-solucion"
  | "publicacion-retirada";
type PreviewDepth = 1 | 2 | 3;
type PreviewVideoOrientation = "horizontal" | "vertical";
type PreviewDates =
  "evento" | "reporte" | "ambas" | "seguimiento" | "completo" | "cierre" | "ninguna";
type PreviewComplement =
  "ninguna" | "referencia" | "comunidad" | "nombre" | "institucional" | "desconocida";

type PreviewScenario = {
  context: PreviewContext;
  adminScenario: PreviewAdminScenario;
  adminAttentionAt: string | null;
  photoCount: 0 | 1 | 2 | 3;
  includeVideo: boolean;
  videoOrientation: PreviewVideoOrientation;
  category: MiVeredaCategoria;
  level2Id: string;
  level3Id: string;
  depth: PreviewDepth;
  status: EstadoPublico;
  attention: boolean;
  dates: PreviewDates;
  complement: PreviewComplement;
  estadoViaPreview: EstadoViaPreview | null;
  estadoServicioPreview: EstadoServicioPreview | null;
  antecedenteViaHistorico: boolean;
  afectacionesPreview: AfectacionPreview[];
  estadoAfectacionesPreview: EstadoAfectacionesEspecialesPreview | null;
  dark: boolean;
};

const INITIAL_SCENARIO: PreviewScenario = {
  context: "publico",
  adminScenario: "reporte-pendiente",
  adminAttentionAt: null,
  photoCount: 1,
  includeVideo: false,
  videoOrientation: "horizontal",
  category: "via",
  level2Id: "derrumbe_via",
  level3Id: "",
  depth: 2,
  status: "verificado_activo",
  attention: false,
  dates: "completo",
  complement: "referencia",
  estadoViaPreview: null,
  estadoServicioPreview: null,
  antecedenteViaHistorico: false,
  afectacionesPreview: [],
  estadoAfectacionesPreview: null,
  dark: false,
};

const ADMIN_SCENARIOS: readonly { value: PreviewAdminScenario; label: string }[] = [
  { value: "reporte-pendiente", label: "Reporte pendiente" },
  { value: "publicacion-activa", label: "Publicación activa" },
  { value: "publicacion-en-atencion", label: "Publicación en atención" },
  { value: "publicacion-solucionada", label: "Publicación cerrada · solucionada" },
  { value: "publicacion-cerrada-sin-solucion", label: "Publicación cerrada · sin solución" },
  { value: "publicacion-retirada", label: "Publicación retirada · borde sin acciones" },
  { value: "reporte-rechazado", label: "Reporte rechazado" },
];

function estadoAdminPublico(scenario: PreviewAdminScenario): EstadoPublico {
  if (scenario === "publicacion-en-atencion") return "en_atencion";
  if (scenario === "publicacion-solucionada") return "verificado_solucionado";
  if (scenario === "publicacion-cerrada-sin-solucion") return "cerrado_sin_solucion";
  if (scenario === "publicacion-retirada") return "no_clasificado";
  return "verificado_activo";
}

function esEscenarioDePublicacion(scenario: PreviewAdminScenario) {
  return scenario.startsWith("publicacion-");
}

const ESTADOS_PREVIEW: readonly EstadoPublico[] = [
  "en_revision",
  "verificado_activo",
  "en_atencion",
  "verificado_solucionado",
  "cerrado_sin_solucion",
  "no_clasificado",
];

const COMPLEMENT_LABELS: Record<PreviewComplement, string> = {
  ninguna: "Sin información complementaria",
  referencia: "Referencia del lugar disponible",
  comunidad: "Origen comunitario conocido (fixture sintética)",
  nombre: "Nombre autorizado (fixture sintética)",
  institucional: "Entidad institucional (fixture sintética)",
  desconocida: "Origen desconocido (campo omitido)",
};

function categoriaCatalogo(categoria: MiVeredaCategoria): ReporteCategoria {
  return categoria === "aviso" ? "otro" : categoria;
}

function tablaPublicacion(categoria: MiVeredaCategoria) {
  if (categoria === "emergencia") return "emergencias" as const;
  if (categoria === "via") return "vias" as const;
  if (categoria === "servicio") return "servicios" as const;
  return "avisos" as const;
}

function estadoOperativoDe(estado: EstadoPublico) {
  switch (estado) {
    case "en_revision":
      return "pendiente";
    case "verificado_activo":
      return "verificado y activo";
    case "en_atencion":
      return "en atención";
    case "verificado_solucionado":
      return "solucionado";
    case "cerrado_sin_solucion":
      return "no solucionado";
    default:
      return "estado anterior no normalizado";
  }
}

export function PreviewApp() {
  const [scenario, setScenario] = useState(INITIAL_SCENARIO);
  const [volverNotice, setVolverNotice] = useState("");
  const [isolationOk, setIsolationOk] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", scenario.dark);
  }, [scenario.dark]);

  useEffect(() => {
    const handleAdminPreviewAction = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          type?: string;
          target?: { table?: string; id?: string };
          at?: string;
          options?: unknown;
        }>
      ).detail;
      if (
        detail?.type === "verifyReport" &&
        detail.target?.id === fixtureSuperadmin.id &&
        detail.options !== null &&
        typeof detail.options === "object"
      ) {
        const options = detail.options as Record<string, unknown>;
        const categoria = options["categoria"];
        const categoriaPublica = categoria === "otro" ? "aviso" : categoria;
        if (
          categoriaPublica === "emergencia" ||
          categoriaPublica === "via" ||
          categoriaPublica === "servicio" ||
          categoriaPublica === "aviso"
        ) {
          const estadoVia = options["estadoVia"];
          const estadoServicio = options["estadoServicio"];
          const afectaciones = options["afectaciones"];
          const estadoAfectaciones = options["estadoAfectaciones"];
          const estadoAfectacionesPreview =
            OPCIONES_ESPECIALES_AFECTACIONES_PREVIEW.find(
              (item) => item.value === estadoAfectaciones,
            )?.value ?? null;
          setScenario((current) => ({
            ...current,
            context: "superadmin",
            adminScenario: "publicacion-activa",
            category: categoriaPublica,
            status: "verificado_activo",
            estadoViaPreview:
              categoriaPublica === "via" &&
              (estadoVia === "habilitada" ||
                estadoVia === "precaucion" ||
                estadoVia === "cerrada" ||
                estadoVia === "sin_confirmar")
                ? estadoVia
                : null,
            estadoServicioPreview:
              categoriaPublica === "servicio" &&
              (estadoServicio === "Normal" ||
                estadoServicio === "Intermitente" ||
                estadoServicio === "Interrumpido" ||
                estadoServicio === "sin_confirmar")
                ? estadoServicio
                : null,
            antecedenteViaHistorico: categoriaPublica === "via" && current.antecedenteViaHistorico,
            afectacionesPreview:
              categoriaPublica === "emergencia" &&
              !estadoAfectacionesPreview &&
              Array.isArray(afectaciones)
                ? afectaciones.filter((value): value is AfectacionPreview =>
                    AFECTACIONES_PREVIEW.some((item) => item.value === value),
                  )
                : [],
            estadoAfectacionesPreview:
              categoriaPublica === "emergencia" ? estadoAfectacionesPreview : null,
          }));
          return;
        }
      }
      if (
        detail?.type !== "markInAttention" ||
        detail.target?.id !== fixturePublica.publicacion_id ||
        detail.target.table !== fixturePublica.publicacion_tabla
      ) {
        return;
      }
      setScenario((current) => ({
        ...current,
        context: "superadmin",
        adminScenario: "publicacion-en-atencion",
        adminAttentionAt: detail.at ?? "2026-11-27T11:30:00-05:00",
      }));
    };

    window.addEventListener("av-admin-preview-action", handleAdminPreviewAction);
    return () => window.removeEventListener("av-admin-preview-action", handleAdminPreviewAction);
  }, []);

  useEffect(() => {
    const refresh = () => {
      const guard = window.__AV_PREVIEW_ISOLATION__;
      setIsolationOk(
        guard !== undefined &&
          guard.externalAttempts.length === 0 &&
          guard.cspViolations.length === 0 &&
          guard.supabaseCalls === 0,
      );
    };
    refresh();
    window.addEventListener("av-preview-isolation-update", refresh);
    return () => window.removeEventListener("av-preview-isolation-update", refresh);
  }, []);

  const catalogCategory = CATEGORIAS.find(
    (item) => item.value === categoriaCatalogo(scenario.category),
  );
  const level2Options = catalogCategory?.subcategorias ?? [];
  const selectedLevel2 = level2Options.find((item) => item.id === scenario.level2Id) ?? null;
  const level3Options = selectedLevel2?.children ?? [];
  const selectedLevel3 = level3Options.find((item) => item.id === scenario.level3Id) ?? null;
  const selectedPhotos = evidenciasPreview.fotos.slice(0, scenario.photoCount);
  const selectedVideo = scenario.includeVideo
    ? scenario.videoOrientation === "vertical"
      ? evidenciasPreview.videoVertical
      : evidenciasPreview.video
    : null;
  const evidenciasSeleccionadas = selectedVideo
    ? [...selectedPhotos, selectedVideo]
    : selectedPhotos;
  const primaryPhoto = selectedPhotos[0]?.src ?? null;
  const adminPublicationScenario =
    scenario.context === "superadmin" && esEscenarioDePublicacion(scenario.adminScenario);
  const estadoDetalle = adminPublicationScenario
    ? estadoAdminPublico(scenario.adminScenario)
    : scenario.status;
  const classifiedLabel =
    scenario.depth === 3 && selectedLevel3
      ? selectedLevel3.label
      : scenario.depth >= 2 && selectedLevel2
        ? selectedLevel2.label
        : (catalogCategory?.label ?? "Reporte comunitario");
  const tipo =
    scenario.category === "servicio" && selectedLevel2
      ? selectedLevel2.id
      : scenario.depth === 3 && selectedLevel3
        ? selectedLevel3.id
        : scenario.depth >= 2 && selectedLevel2
          ? selectedLevel2.id
          : null;
  const clasificacionPreview = [
    catalogCategory?.label,
    ...(scenario.depth >= 2 && selectedLevel2 ? [selectedLevel2.label] : []),
    ...(scenario.depth === 3 && selectedLevel3 ? [selectedLevel3.label] : []),
  ].filter((nivel): nivel is string => Boolean(nivel));
  const tituloEscenario =
    scenario.category === "via" && scenario.level2Id === "derrumbe_via"
      ? "Derrumbe en el camino hacia La Clara"
      : `${classifiedLabel} · La Clara`;
  const fixtureSuperadminPreview = {
    ...fixtureSuperadmin,
    categoria: scenario.category === "aviso" ? "otro" : scenario.category,
    titulo: tituloEscenario,
    publicacion_tabla: tablaPublicacion(scenario.category),
  };
  const fechaEvento =
    scenario.dates === "evento" ||
    scenario.dates === "ambas" ||
    scenario.dates === "seguimiento" ||
    scenario.dates === "completo"
      ? fixturePublica.fecha_evento
      : null;
  const fechaReporte =
    scenario.dates === "reporte" ||
    scenario.dates === "ambas" ||
    scenario.dates === "seguimiento" ||
    scenario.dates === "completo" ||
    scenario.dates === "cierre"
      ? fixturePublica.created_at
      : null;
  const fechaDetalle =
    scenario.dates === "evento" ||
    scenario.dates === "ambas" ||
    scenario.dates === "seguimiento" ||
    scenario.dates === "completo"
      ? (fixturePublica.fecha_evento ?? "")
      : scenario.dates === "reporte"
        ? fixturePublica.created_at
        : "";
  const fechaCierre =
    (scenario.dates === "cierre" || scenario.dates === "completo") &&
    (estadoDetalle === "verificado_solucionado" || estadoDetalle === "cerrado_sin_solucion")
      ? "2026-11-28T16:10:00-05:00"
      : null;
  const seguimientoSintetico = {
    reportadoEn:
      scenario.dates === "reporte" ||
      scenario.dates === "ambas" ||
      scenario.dates === "seguimiento" ||
      scenario.dates === "completo"
        ? fixturePublica.created_at
        : null,
    revisadoEn: scenario.dates === "seguimiento" ? "2026-11-25T14:45:00-05:00" : null,
    verificadoEn:
      (scenario.dates === "seguimiento" || scenario.dates === "completo") &&
      ["verificado_activo", "en_atencion", "verificado_solucionado"].includes(estadoDetalle)
        ? "2026-11-26T09:10:00-05:00"
        : null,
    cerradoEn:
      estadoDetalle === "verificado_solucionado" &&
      (scenario.dates === "cierre" || scenario.dates === "completo")
        ? fechaCierre
        : null,
    atencion:
      estadoDetalle === "en_atencion"
        ? {
            periodo: "actual" as const,
            fecha:
              scenario.dates === "seguimiento" || scenario.dates === "completo"
                ? (scenario.adminAttentionAt ?? "2026-11-27T11:30:00-05:00")
                : null,
          }
        : estadoDetalle === "verificado_solucionado" && scenario.attention
          ? {
              periodo: "historica" as const,
              fecha:
                scenario.dates === "seguimiento" || scenario.dates === "completo"
                  ? (scenario.adminAttentionAt ?? "2026-11-27T11:30:00-05:00")
                  : null,
            }
          : null,
    ...(estadoDetalle === "verificado_solucionado" && scenario.category === "aviso"
      ? { etiquetaFinal: "Culminado" }
      : {}),
  };
  const complementoSintetico =
    scenario.complement === "comunidad"
      ? { reportadoPor: { tipo: "comunidad" as const } }
      : scenario.complement === "nombre"
        ? { reportadoPor: { tipo: "nombre" as const, nombre: "Nombre sintético autorizado" } }
        : scenario.complement === "institucional"
          ? {
              reportadoPor: {
                tipo: "institucional" as const,
                entidad: "Entidad institucional de prueba",
              },
            }
          : undefined;
  const fixtureServicioSeleccionado =
    scenario.category === "servicio"
      ? fixturesServiciosPublicos.find((fixture) => fixture.tipo === tipo)
      : undefined;
  const fixturePublicacionSeleccionada =
    scenario.context === "superadmin" && scenario.adminScenario === "publicacion-solucionada"
      ? fixturePublicacionCerrada
      : (fixtureServicioSeleccionado ?? fixturePublica);
  const publicacion = {
    ...fixturePublicacionSeleccionada,
    publicacion_tabla: tablaPublicacion(scenario.category),
    categoria: scenario.category,
    titulo: tituloEscenario,
    descripcion:
      "Descripción ficticia para revisar la lectura del reporte. No representa una publicación real ni una condición verificada.",
    lugar: scenario.complement === "referencia" ? fixturePublica.lugar : null,
    estado_operativo:
      scenario.context === "superadmin" && scenario.adminScenario === "publicacion-retirada"
        ? "retirado"
        : estadoOperativoDe(estadoDetalle),
    resultado:
      scenario.context === "superadmin" && scenario.adminScenario === "publicacion-retirada"
        ? "retirado"
        : estadoDetalle === "verificado_solucionado"
          ? "solucionado"
          : estadoDetalle === "cerrado_sin_solucion"
            ? "no solucionado"
            : null,
    cerrado_en: fechaCierre,
    foto_url: primaryPhoto,
    fecha_evento: fechaEvento,
    created_at: fechaReporte ?? "",
    tipo,
  };
  const emergenciaSinVerificar =
    scenario.category === "emergencia" && scenario.status === "en_revision";
  const evidenceSummary = `${scenario.photoCount} ${scenario.photoCount === 1 ? "foto" : "fotos"}${
    selectedVideo ? " + 1 video de 4 s" : ""
  }`;
  const classificationSummary = clasificacionPreview.join(" / ");
  const contextSummary =
    scenario.context === "publico"
      ? `Escenario público: ${evidenceSummary} · ${classificationSummary} · ${ETIQUETAS_ESTADO_PUBLICO[scenario.status]} · ${COMPLEMENT_LABELS[scenario.complement]}.`
      : scenario.context === "superadmin"
        ? `Contexto Superadmin: ${ADMIN_SCENARIOS.find((item) => item.value === scenario.adminScenario)?.label ?? "escenario sintético"} · acciones de prueba solo en memoria.`
        : "Contexto local: objeto sintético en memoria · sin IndexedDB ni persistencia.";

  function cambiarCategoria(value: MiVeredaCategoria) {
    const config = CATEGORIAS.find((item) => item.value === categoriaCatalogo(value));
    setScenario((current) => ({
      ...current,
      category: value,
      level2Id: config?.subcategorias[0]?.id ?? "",
      level3Id: "",
      depth: config?.subcategorias.length ? 2 : 1,
      estadoViaPreview: null,
      estadoServicioPreview: null,
      antecedenteViaHistorico: false,
      afectacionesPreview: [],
      estadoAfectacionesPreview: null,
    }));
  }

  function actualizarEscenario(changes: Partial<PreviewScenario>) {
    setScenario((current) => ({ ...current, ...changes }));
  }

  function actualizarAfectacionPublica(value: AfectacionPreview, seleccionada: boolean) {
    setScenario((current) => {
      const afectacionesActuales = current.afectacionesPreview.filter((item) => item !== value);
      return {
        ...current,
        afectacionesPreview: seleccionada ? [...afectacionesActuales, value] : afectacionesActuales,
        estadoAfectacionesPreview: null,
      };
    });
  }

  function actualizarEstadoAfectacionesPublico(
    value: EstadoAfectacionesEspecialesPreview,
    seleccionada: boolean,
  ) {
    setScenario((current) => ({
      ...current,
      afectacionesPreview: [],
      estadoAfectacionesPreview: seleccionada
        ? value
        : current.estadoAfectacionesPreview === value
          ? null
          : current.estadoAfectacionesPreview,
    }));
  }

  function linkVolver() {
    return (
      <button
        type="button"
        className="reportes-back-link preview-back-button"
        onClick={() =>
          setVolverNotice("La navegación se mantiene dentro de este laboratorio local.")
        }
      >
        ← Volver (simulado)
      </button>
    );
  }

  const detalle =
    scenario.context === "superadmin" && scenario.adminScenario === "reporte-pendiente" ? (
      <ReporteDetalleCompartido
        modo="admin"
        reporte={fixtureSuperadminPreview}
        estado={fixtureSuperadminPreview.estado}
        fotoUrl={evidenciasPreview.fotos[0]?.src ?? null}
        antecedenteViaHistoricoPreview={
          scenario.category === "via" && scenario.antecedenteViaHistorico
        }
        navegacion={linkVolver()}
        acciones={<ReportePendienteAcciones reporte={fixtureSuperadminPreview} />}
      />
    ) : scenario.context === "superadmin" && scenario.adminScenario === "reporte-rechazado" ? (
      <ReporteDetalleCompartido
        modo="admin"
        reporte={fixtureSuperadminRechazado}
        estado="rechazado"
        fotoUrl={evidenciasPreview.fotos[0]?.src ?? null}
        navegacion={linkVolver()}
      />
    ) : scenario.context === "local" ? (
      <ReporteDetalleCompartido
        modo="local"
        reporte={fixtureLocal}
        onVolver={() => setVolverNotice("Regreso local simulado.")}
      />
    ) : (
      <ReporteDetalleCompartido
        modo="publico"
        publicacion={publicacion}
        estado={estadoDetalle}
        fecha={fechaDetalle}
        fotoUrl={primaryPhoto}
        emergenciaSinVerificar={scenario.context === "publico" && emergenciaSinVerificar}
        clasificacionPreview={clasificacionPreview}
        {...(scenario.category === "via"
          ? {
              estadoViaPreview: scenario.estadoViaPreview,
              antecedenteViaHistoricoPreview: scenario.antecedenteViaHistorico,
            }
          : {})}
        {...(scenario.category === "servicio"
          ? { condicionServicioPreview: scenario.estadoServicioPreview }
          : {})}
        {...(scenario.category === "emergencia"
          ? {
              afectacionesPreview: scenario.afectacionesPreview,
              estadoAfectacionesPreview: scenario.estadoAfectacionesPreview,
            }
          : {})}
        ubicacion="Vereda La Clara · Ebéjico, Antioquia"
        procedenciaAviso={null}
        evidenciasPresentacion={evidenciasSeleccionadas}
        {...(complementoSintetico ? { informacionComplementaria: complementoSintetico } : {})}
        seguimiento={seguimientoSintetico}
        navegacion={linkVolver()}
        {...(adminPublicationScenario
          ? {
              acciones: (
                <PublicacionDetalleAcciones publicacion={publicacion} estado={estadoDetalle} />
              ),
            }
          : {})}
      />
    );

  return (
    <main className="preview-shell" data-preview-marker={AV_PREVIEW_ONLY_MARKER}>
      <header className="preview-toolbar">
        <div className="preview-toolbar-copy">
          <p className="preview-kicker">Laboratorio aislado</p>
          <h1>Detalle de reporte · fixture local</h1>
          <p>
            Componentes reales, datos ficticios y medios locales. Sin sesión, servicios externos ni
            persistencia.
          </p>
        </div>
        <div className="preview-toolbar-controls">
          <span
            className={`preview-isolation-status ${isolationOk ? "is-safe" : "is-blocked"}`}
            role="status"
            aria-live="polite"
          >
            {isolationOk
              ? "Aislamiento activo · sin solicitudes"
              : "Actividad externa bloqueada; revisar guardia"}
          </span>
          <button
            type="button"
            className="preview-theme-toggle"
            aria-pressed={scenario.dark}
            onClick={() => setScenario((current) => ({ ...current, dark: !current.dark }))}
          >
            Tema {scenario.dark ? "noche" : "día"}
          </button>
        </div>
      </header>

      {volverNotice && (
        <p className="preview-local-notice" role="status">
          {volverNotice}
        </p>
      )}

      <fieldset className="preview-controls" aria-describedby="preview-controls-note">
        <legend>Escenarios sintéticos · controles solo del laboratorio</legend>
        <p id="preview-controls-note" className="preview-controls-note">
          Los cambios son locales a esta pestaña. No se autentican, consultan ni guardan. La
          autoría/procedencia, cuando se seleccione, será únicamente una fixture rotulada como tal.
        </p>

        <div className="preview-control-grid">
          <label className="preview-control" htmlFor="preview-context">
            <span>Contexto</span>
            <select
              id="preview-context"
              value={scenario.context}
              onChange={(event) =>
                actualizarEscenario({ context: event.currentTarget.value as PreviewContext })
              }
            >
              <option value="publico">Público</option>
              <option value="superadmin">Superadmin · solo presentación</option>
              <option value="local">Mis reportes · fixture local</option>
            </select>
          </label>

          {scenario.context === "superadmin" && (
            <label className="preview-control" htmlFor="preview-admin-scenario">
              <span>Escenario Superadmin</span>
              <select
                id="preview-admin-scenario"
                value={scenario.adminScenario}
                onChange={(event) =>
                  actualizarEscenario({
                    adminScenario: event.currentTarget.value as PreviewAdminScenario,
                    adminAttentionAt: null,
                  })
                }
              >
                {ADMIN_SCENARIOS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="preview-control" htmlFor="preview-photo-count">
            <span>Fotografías</span>
            <select
              id="preview-photo-count"
              value={scenario.photoCount}
              disabled={scenario.context !== "publico"}
              onChange={(event) =>
                actualizarEscenario({
                  photoCount: Number(event.currentTarget.value) as PreviewScenario["photoCount"],
                })
              }
            >
              <option value="0">Ninguna</option>
              <option value="1">1 fotografía</option>
              <option value="2">2 fotografías</option>
              <option value="3">3 fotografías</option>
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-video">
            <span>Video sintético local</span>
            <span className="preview-checkbox-row">
              <input
                id="preview-video"
                type="checkbox"
                checked={scenario.includeVideo}
                disabled={scenario.context !== "publico"}
                onChange={(event) =>
                  actualizarEscenario({ includeVideo: event.currentTarget.checked })
                }
              />
              Incluir video de 4 segundos
            </span>
          </label>

          <label className="preview-control" htmlFor="preview-video-orientation">
            <span>Orientación del video sintético</span>
            <select
              id="preview-video-orientation"
              value={scenario.videoOrientation}
              disabled={scenario.context !== "publico"}
              onChange={(event) =>
                actualizarEscenario({
                  videoOrientation: event.currentTarget.value as PreviewVideoOrientation,
                })
              }
            >
              <option value="horizontal">Horizontal · 16:9</option>
              <option value="vertical">Vertical · 9:16</option>
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-category">
            <span>Categoría</span>
            <select
              id="preview-category"
              value={scenario.category}
              disabled={
                scenario.context === "local" ||
                (scenario.context === "superadmin" &&
                  scenario.adminScenario !== "reporte-pendiente")
              }
              onChange={(event) => cambiarCategoria(event.currentTarget.value as MiVeredaCategoria)}
            >
              <option value="emergencia">Emergencias</option>
              <option value="via">Vías</option>
              <option value="servicio">Servicios</option>
              <option value="aviso">Avisos</option>
            </select>
          </label>

          {scenario.context === "publico" && scenario.category === "emergencia" && (
            <fieldset
              id="preview-public-feature-affectations"
              className="preview-public-feature-fieldset"
            >
              <legend>Afectaciones confirmadas</legend>
              <p className="preview-public-feature-note">
                Marca una o varias opciones. Si dejas todo vacío, el detalle indicará que no hay
                información confirmada.
              </p>
              <div className="preview-public-feature-options">
                {AFECTACIONES_PREVIEW.map(({ value, label, Icon }) => (
                  <label className="preview-checkbox-row preview-public-feature-option" key={value}>
                    <input
                      id={`preview-public-affect-${value}`}
                      type="checkbox"
                      checked={scenario.afectacionesPreview.includes(value)}
                      onChange={(event) =>
                        actualizarAfectacionPublica(value, event.currentTarget.checked)
                      }
                    />
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <div className="preview-public-feature-options preview-public-feature-special-options">
                {OPCIONES_ESPECIALES_AFECTACIONES_PREVIEW.map(({ value, label, Icon }) => (
                  <label className="preview-checkbox-row preview-public-feature-option" key={value}>
                    <input
                      id={`preview-public-affect-${value}`}
                      type="checkbox"
                      checked={scenario.estadoAfectacionesPreview === value}
                      onChange={(event) =>
                        actualizarEstadoAfectacionesPublico(value, event.currentTarget.checked)
                      }
                    />
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {scenario.context === "publico" && scenario.category === "via" && (
            <fieldset
              id="preview-public-feature-via-condition"
              className="preview-public-feature-fieldset"
            >
              <legend>Transitabilidad</legend>
              <p className="preview-public-feature-note">
                Selecciona explícitamente la condición de la vía; no se asigna una opción por
                defecto.
              </p>
              <div className="preview-public-feature-options">
                {ESTADOS_VIA_PREVIEW.map(({ value, label, Icon }) => (
                  <label className="preview-checkbox-row preview-public-feature-option" key={value}>
                    <input
                      id={`preview-public-via-condition-${value}`}
                      type="radio"
                      name="preview-public-via-condition"
                      value={value}
                      checked={scenario.estadoViaPreview === value}
                      onChange={() => actualizarEscenario({ estadoViaPreview: value })}
                    />
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {scenario.context === "publico" && scenario.category === "servicio" && (
            <fieldset
              id="preview-public-feature-service-condition"
              className="preview-public-feature-fieldset"
            >
              <legend>Estado del servicio</legend>
              <p className="preview-public-feature-note">
                Selecciona un estado operativo para la fixture pública. No se elige ninguno
                automáticamente.
              </p>
              <div className="preview-public-feature-options">
                {ESTADOS_SERVICIO_PREVIEW.map(({ value, label, Icon }) => (
                  <label className="preview-checkbox-row preview-public-feature-option" key={value}>
                    <input
                      id={`preview-public-service-condition-${value.toLowerCase()}`}
                      type="radio"
                      name="preview-public-service-condition"
                      value={value}
                      checked={scenario.estadoServicioPreview === value}
                      onChange={() => actualizarEscenario({ estadoServicioPreview: value })}
                    />
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <label className="preview-control" htmlFor="preview-level-2">
            <span>Clasificación · nivel 2</span>
            <select
              id="preview-level-2"
              value={scenario.level2Id}
              disabled={
                scenario.context === "local" ||
                (scenario.context === "superadmin" &&
                  scenario.adminScenario !== "reporte-pendiente") ||
                !level2Options.length
              }
              onChange={(event) => {
                const value = event.currentTarget.value;
                const level3Id =
                  level2Options.find((item) => item.id === value)?.children?.[0]?.id ?? "";
                actualizarEscenario({ level2Id: value, level3Id });
              }}
            >
              <option value="">Sin nivel 2</option>
              {level2Options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-level-3">
            <span>Clasificación · nivel 3</span>
            <select
              id="preview-level-3"
              value={scenario.level3Id}
              disabled={
                scenario.context === "local" ||
                (scenario.context === "superadmin" &&
                  scenario.adminScenario !== "reporte-pendiente") ||
                !level3Options.length
              }
              onChange={(event) => actualizarEscenario({ level3Id: event.currentTarget.value })}
            >
              <option value="">Sin nivel 3</option>
              {level3Options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-depth">
            <span>Niveles visibles</span>
            <select
              id="preview-depth"
              value={scenario.depth}
              disabled={
                scenario.context === "local" ||
                (scenario.context === "superadmin" &&
                  scenario.adminScenario !== "reporte-pendiente")
              }
              onChange={(event) =>
                actualizarEscenario({ depth: Number(event.currentTarget.value) as PreviewDepth })
              }
            >
              <option value="1">1 nivel</option>
              <option value="2">Hasta 2 niveles</option>
              <option value="3" disabled={!level3Options.length}>
                3 niveles
              </option>
            </select>
          </label>

          {scenario.category === "via" && scenario.context !== "local" && (
            <label className="preview-control" htmlFor="preview-via-historical">
              <span>Antecedente vial histórico</span>
              <span className="preview-checkbox-row">
                <input
                  id="preview-via-historical"
                  type="checkbox"
                  checked={scenario.antecedenteViaHistorico}
                  disabled={
                    scenario.context === "superadmin" &&
                    scenario.adminScenario !== "reporte-pendiente"
                  }
                  onChange={(event) =>
                    actualizarEscenario({ antecedenteViaHistorico: event.currentTarget.checked })
                  }
                />
                Mostrar «Afectada» solo como antecedente
              </span>
            </label>
          )}

          <label className="preview-control" htmlFor="preview-state">
            <span>Estado actual (solo público)</span>
            <select
              id="preview-state"
              value={scenario.status}
              disabled={scenario.context !== "publico"}
              onChange={(event) =>
                actualizarEscenario({ status: event.currentTarget.value as EstadoPublico })
              }
            >
              {ESTADOS_PREVIEW.map((value) => (
                <option key={value} value={value}>
                  {ETIQUETAS_ESTADO_PUBLICO[value]}
                </option>
              ))}
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-attention">
            <span>Atención histórica acreditada</span>
            <span className="preview-checkbox-row">
              <input
                id="preview-attention"
                type="checkbox"
                checked={scenario.attention}
                disabled={
                  scenario.context !== "publico" || scenario.status !== "verificado_solucionado"
                }
                onChange={(event) =>
                  actualizarEscenario({ attention: event.currentTarget.checked })
                }
              />
              Mostrar fixture sintética
            </span>
          </label>

          <label className="preview-control" htmlFor="preview-dates">
            <span>Disponibilidad de fechas</span>
            <select
              id="preview-dates"
              value={scenario.dates}
              disabled={scenario.context !== "publico"}
              onChange={(event) =>
                actualizarEscenario({ dates: event.currentTarget.value as PreviewDates })
              }
            >
              <option value="completo">Seguimiento completo</option>
              <option value="ambas">Evento y reporte</option>
              <option value="seguimiento">Fechas de seguimiento (fixture)</option>
              <option value="evento">Solo evento</option>
              <option value="reporte">Solo reporte</option>
              <option value="cierre">Cierre (si aplica)</option>
              <option value="ninguna">Sin fecha mostrada</option>
            </select>
          </label>

          <label className="preview-control" htmlFor="preview-complement">
            <span>Información complementaria</span>
            <select
              id="preview-complement"
              value={scenario.complement}
              disabled={scenario.context !== "publico"}
              onChange={(event) =>
                actualizarEscenario({ complement: event.currentTarget.value as PreviewComplement })
              }
            >
              {(Object.entries(COMPLEMENT_LABELS) as [PreviewComplement, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>

        <p className="preview-scenario-summary" role="status" aria-live="polite">
          {contextSummary}
          {scenario.context === "publico" &&
            selectedVideo &&
            " El reproductor de video solo se monta tras una acción explícita."}
        </p>
      </fieldset>

      <section className="preview-rendered-detail" aria-label="Vista previa del componente real">
        {scenario.context === "superadmin" && (
          <p className="preview-context-note" role="note">
            Contexto administrativo sintético. La acción «Marcar en atención» solo actualiza esta
            fixture en memoria; no se conecta a Supabase ni ejecuta operaciones persistentes.
          </p>
        )}
        {scenario.context === "local" && (
          <p className="preview-context-note" role="note">
            Contexto local sintético en memoria. La fixture no utiliza IndexedDB ni archivos
            persistidos.
          </p>
        )}
        {detalle}
      </section>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Falta el contenedor #root del laboratorio aislado.");

const previewQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const previewRootRoute = createRootRoute({ component: () => <Outlet /> });
const previewIndexRoute = createRoute({
  getParentRoute: () => previewRootRoute,
  path: "/",
  component: PreviewApp,
});
const previewRouter = createRouter({
  routeTree: previewRootRoute.addChildren([previewIndexRoute]),
});

function PreviewHarness() {
  return (
    <QueryClientProvider client={previewQueryClient}>
      <RouterProvider router={previewRouter as never} />
    </QueryClientProvider>
  );
}

createRoot(rootElement).render(<PreviewHarness />);
