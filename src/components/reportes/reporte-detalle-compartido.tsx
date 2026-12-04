import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CircleHelp,
  Hash,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Share2,
  TriangleAlert,
  UserRound,
  Video,
} from "lucide-react";
import {
  EtiquetaProcedenciaAviso,
  type ProcedenciaAvisoPublica,
} from "@/components/reportes/etiqueta-procedencia-aviso";
import { EstadoAdministrativoChip, EstadoPublicoChip } from "@/components/reportes/estado-publico";
import { DescargaReportePdf } from "@/components/reportes/descarga-reporte-pdf";
import { GaleriaEvidencias, type EvidenciaDetalle } from "@/components/reportes/galeria-evidencias";
import {
  InformacionComplementaria,
  type AtribucionReportantePresentacion,
} from "@/components/reportes/informacion-complementaria";
import {
  SeguimientoReporte,
  type DatosSeguimientoPresentacion,
} from "@/components/reportes/seguimiento-reporte";
import { ReportarEvidencePreview } from "@/components/reportar/reportar-evidence-preview";
import { toast } from "sonner";
import { etiquetaTipoAvisoDe } from "@/lib/avisos-publicos";
import {
  categoriaConfig,
  etiquetaMotivoSinEvidencia,
  subcategoriaPorId,
  type ReporteSubcategoria,
} from "@/lib/reportar/catalogo";
import { etiquetaTipoLugar, territorioPorId } from "@/lib/reportar/mock-data";
import { etiquetaTipoServicioDe } from "@/lib/servicios-publicos";
import { etiquetaCondicionViaDe } from "@/lib/vias-publicas";
import {
  ANTECEDENTE_VIA_HISTORICO_PREVIEW,
  AFECTACIONES_PREVIEW,
  ESTADOS_VIA_PREVIEW,
  ESTADOS_SERVICIO_PREVIEW,
  type EstadoAfectacionesEspecialesPreview,
  type AfectacionPreview,
  type EstadoServicioPreview,
  type EstadoViaPreview,
} from "@/lib/reporte-presentacion-preview";
import {
  ETIQUETAS_CATEGORIA_PUBLICA,
  ETIQUETAS_ESTADO_PUBLICO,
  coordenadasPublicasDe,
  fechaHoraPublica,
  ilustracionPublicaDe,
  type EstadoPublico,
} from "@/lib/reportes-publicos";
import type { AdminReportDetail, AdminRejectedReportDetail } from "@/lib/admin-data";
import type { MiVeredaCategoria, MiVeredaPublicacion } from "@/lib/mi-vereda-cartelera";
import { crearDatosReportePdfLocal, crearDatosReportePdfPublico } from "@/lib/reportes-pdf-datos";
import type { ReporteLocal } from "@/lib/reportar/local-history";
import type { ReporteEvidencia } from "@/lib/reportar/types";

type ReporteDetallePublicoProps = {
  modo: "publico";
  publicacion: MiVeredaPublicacion;
  estado: EstadoPublico;
  fecha: string;
  fotoUrl: string | null;
  emergenciaSinVerificar: boolean;
  clasificacionPreview?: readonly string[];
  estadoViaPreview?: EstadoViaPreview | null;
  antecedenteViaHistoricoPreview?: boolean;
  condicionServicioPreview?: EstadoServicioPreview | null;
  afectacionesPreview?: readonly AfectacionPreview[];
  estadoAfectacionesPreview?: EstadoAfectacionesEspecialesPreview | null;
  ubicacion: string | null;
  procedenciaAviso: ProcedenciaAvisoPublica | null;
  evidenciasPresentacion?: readonly EvidenciaDetalle[];
  informacionComplementaria?: {
    reportadoPor?: AtribucionReportantePresentacion | null;
  };
  seguimiento?: DatosSeguimientoPresentacion;
  navegacion: ReactNode;
  acciones?: ReactNode;
};

type ReporteDetalleLocalProps = {
  modo: "local";
  reporte: ReporteLocal;
  onVolver: () => void;
};

type ReporteDetalleAdminProps = {
  modo: "admin";
  reporte: AdminRejectedReportDetail | AdminReportDetail;
  estado: string;
  fotoUrl: string | null;
  antecedenteViaHistoricoPreview?: boolean;
  navegacion: ReactNode;
  acciones?: ReactNode;
};

type ReporteDetalleCompartidoProps =
  ReporteDetallePublicoProps | ReporteDetalleLocalProps | ReporteDetalleAdminProps;

type ReporteDetalleEstructuraProps = {
  navegacion: ReactNode;
  titulo: string;
  tituloId?: string;
  subtitulo?: string;
  clasificacion: ReactNode;
  insigniaEstado: ReactNode;
  aviso?: ReactNode;
  multimedia: ReactNode;
  notaMultimedia: string;
  hechos: ReactNode;
  informacionCategoria?: ReactNode;
  descripcion?: ReactNode;
  notaUbicacion?: ReactNode;
  seguimiento?: ReactNode;
  informacionComplementaria?: ReactNode;
  accionesFinales: ReactNode;
};

export function ReporteDetalleCompartido(props: ReporteDetalleCompartidoProps) {
  if (props.modo === "publico") return <DetallePublico {...props} />;
  if (props.modo === "admin") return <DetalleAdmin {...props} />;
  return <DetalleLocal {...props} />;
}

function ReporteDetalleEstructura({
  navegacion,
  titulo,
  tituloId,
  subtitulo,
  clasificacion,
  insigniaEstado,
  aviso,
  multimedia,
  notaMultimedia,
  hechos,
  informacionCategoria,
  descripcion,
  notaUbicacion,
  seguimiento,
  informacionComplementaria,
  accionesFinales,
}: ReporteDetalleEstructuraProps) {
  return (
    <div className="report-detail-page">
      {navegacion}

      <div className="report-detail-layout">
        <section className="report-detail-media-panel" aria-label="Evidencias del reporte">
          {multimedia}
          {notaMultimedia && <p className="report-detail-media-note">{notaMultimedia}</p>}
        </section>

        <section className="report-detail-info" aria-label="Información principal del reporte">
          <header className="report-detail-header">
            {clasificacion}
            <h1 id={tituloId}>{titulo}</h1>
            <div className="report-detail-current-state">{insigniaEstado}</div>
            {subtitulo && <p className="report-detail-subtitle">{subtitulo}</p>}
          </header>

          {aviso}
          <dl className="report-detail-facts">{hechos}</dl>

          {informacionCategoria}
          {descripcion}
          {notaUbicacion}
        </section>
      </div>

      {seguimiento}
      {informacionComplementaria}
      {accionesFinales && <div className="report-detail-actions">{accionesFinales}</div>}
    </div>
  );
}

function DetallePublico(props: ReporteDetallePublicoProps) {
  const {
    publicacion,
    estado,
    fecha,
    fotoUrl,
    emergenciaSinVerificar,
    clasificacionPreview,
    estadoViaPreview,
    antecedenteViaHistoricoPreview,
    condicionServicioPreview,
    afectacionesPreview,
    estadoAfectacionesPreview,
    ubicacion,
    procedenciaAviso,
    evidenciasPresentacion,
    informacionComplementaria,
    seguimiento,
    navegacion,
    acciones,
  } = props;
  const coordenadas = coordenadasPublicasDe(publicacion);
  const evidencias =
    evidenciasPresentacion ??
    (fotoUrl
      ? [
          {
            id: "foto-publica",
            tipo: "foto" as const,
            src: fotoUrl,
            alt: `Evidencia fotográfica de ${publicacion.titulo}`,
          },
        ]
      : []);
  const fechaTexto = formatearFechaDetalle(fecha);
  const fechaEtiqueta = publicacion.fecha_evento ? "Fecha del evento" : "Fecha del reporte";
  const ubicacionPrincipal = (publicacion.vereda_nombre ?? ubicacion ?? "").trim();
  const referencia =
    publicacion.lugar?.trim() && publicacion.lugar.trim() !== ubicacionPrincipal
      ? publicacion.lugar.trim()
      : null;
  const datosSeguimiento = seguimiento ?? {
    reportadoEn: publicacion.created_at,
    revisadoEn: null,
    verificadoEn: null,
    cerradoEn: estado === "verificado_solucionado" ? publicacion.cerrado_en : null,
    atencion: estado === "en_atencion" ? { periodo: "actual" as const } : null,
  };
  const tipoPdf = publicacion.tipo?.trim()
    ? publicacion.categoria === "emergencia"
      ? (subcategoriaPorId("emergencia", publicacion.tipo)?.label ??
        publicacion.tipo.replaceAll("_", " "))
      : publicacion.categoria === "via"
        ? etiquetaCondicionVia(publicacion)
        : publicacion.categoria === "servicio"
          ? etiquetaTipoServicio(publicacion)
          : etiquetaTipoAviso(publicacion)
    : null;
  const datosPdf = crearDatosReportePdfPublico({
    titulo: publicacion.titulo,
    categoria: ETIQUETAS_CATEGORIA_PUBLICA[publicacion.categoria],
    tipo: tipoPdf,
    estado: ETIQUETAS_ESTADO_PUBLICO[estado],
    fecha: fechaHoraPublica(fecha),
    vereda: ubicacion,
    referencia: publicacion.lugar,
    descripcion: publicacion.descripcion,
    emergenciaSinVerificar,
    fotoUrl,
    coordenadasPublicas: coordenadas,
  });

  return (
    <ReporteDetalleEstructura
      navegacion={navegacion}
      titulo={publicacion.titulo}
      tituloId="reporte-detalle-publico-title"
      clasificacion={clasificacionPublica(
        publicacion.categoria,
        publicacion.tipo,
        clasificacionPreview,
      )}
      insigniaEstado={
        <div className="report-detail-state-badges">
          <EstadoPublicoChip estado={estado} />
          {publicacion.categoria === "via" &&
            estadoViaPreview &&
            (() => {
              const condicion = ESTADOS_VIA_PREVIEW.find((item) => item.value === estadoViaPreview);
              if (!condicion) return null;
              const Icon = condicion.Icon;
              return (
                <span
                  className="report-detail-via-condition"
                  data-transitabilidad={estadoViaPreview}
                >
                  <Icon size={15} aria-hidden="true" />
                  {condicion.value === "sin_confirmar" ? "Estado sin confirmar" : condicion.label}
                </span>
              );
            })()}
          {publicacion.categoria === "via" && antecedenteViaHistoricoPreview && (
            <span
              className="report-detail-via-history"
              aria-label="Antecedente histórico: Afectada"
            >
              <ANTECEDENTE_VIA_HISTORICO_PREVIEW.Icon size={15} aria-hidden="true" />
              {ANTECEDENTE_VIA_HISTORICO_PREVIEW.label}
            </span>
          )}
          {publicacion.categoria === "servicio" &&
            condicionServicioPreview &&
            (() => {
              const condicion = ESTADOS_SERVICIO_PREVIEW.find(
                (item) => item.value === condicionServicioPreview,
              );
              if (!condicion) return null;
              const Icon = condicion.Icon;
              return (
                <span
                  className="report-detail-service-condition"
                  data-condicion={condicionServicioPreview}
                >
                  <Icon size={15} aria-hidden="true" />
                  {condicion.value === "sin_confirmar" ? "Estado sin confirmar" : condicion.label}
                </span>
              );
            })()}
        </div>
      }
      aviso={
        <>
          {publicacion.categoria === "aviso" && (
            <EtiquetaProcedenciaAviso procedencia={procedenciaAviso} />
          )}
          {emergenciaSinVerificar && (
            <aside className="report-detail-unverified" role="note">
              <TriangleAlert size={19} aria-hidden="true" />
              <div>
                <strong>Emergencia no verificada</strong>
                <p>La información aún no ha sido confirmada oficialmente. Actúa con precaución.</p>
              </div>
            </aside>
          )}
        </>
      }
      multimedia={
        <GaleriaEvidencias
          evidencias={evidencias}
          contexto={{
            vereda: publicacion.vereda_nombre,
            tomadaEn: publicacion.capturado_en ?? null,
            publicadaEn: publicacion.created_at,
            coordenadas,
          }}
          emergenciaSinVerificar={emergenciaSinVerificar}
          contenidoSinEvidencia={
            <div className="report-detail-fallback-media">
              <img src={ilustracionPublicaDe(publicacion)} alt="" loading="lazy" />
              <p>Ilustración representativa · este reporte no tiene evidencias adjuntas.</p>
            </div>
          }
        />
      }
      notaMultimedia=""
      hechos={
        <>
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" /> Vereda
            </dt>
            <dd>{ubicacion ?? "Vereda no disponible"}</dd>
          </div>
          {fechaTexto && (
            <div>
              <dt>
                <CalendarDays size={16} aria-hidden="true" /> {fechaEtiqueta}
              </dt>
              <dd>{fechaTexto}</dd>
            </div>
          )}
        </>
      }
      informacionCategoria={
        publicacion.categoria === "emergencia" && afectacionesPreview !== undefined ? (
          <section
            className="report-detail-confirmed-impacts"
            aria-labelledby="report-detail-confirmed-impacts-title"
          >
            <h2 id="report-detail-confirmed-impacts-title">
              <TriangleAlert size={17} aria-hidden="true" />
              Afectaciones
            </h2>
            {estadoAfectacionesPreview === "sin_afectaciones" ? (
              <p className="report-detail-impact-state" data-affect-state="sin_afectaciones">
                <CheckCircle2 size={18} aria-hidden="true" />
                Sin afectaciones
              </p>
            ) : estadoAfectacionesPreview === "afectaciones_sin_confirmar" ? (
              <p
                className="report-detail-impact-state"
                data-affect-state="afectaciones_sin_confirmar"
              >
                <CircleHelp size={18} aria-hidden="true" />
                Afectaciones sin confirmar
              </p>
            ) : afectacionesPreview.length > 0 ? (
              <ul>
                {AFECTACIONES_PREVIEW.filter((item) =>
                  afectacionesPreview.includes(item.value),
                ).map((item) => {
                  const Icon = item.Icon;
                  return (
                    <li key={item.value}>
                      <Icon size={18} aria-hidden="true" />
                      <span>{item.label}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>Sin información confirmada.</p>
            )}
          </section>
        ) : null
      }
      descripcion={
        <div className="report-detail-description">
          <h2>Descripción</h2>
          <p>{publicacion.descripcion || "No hay una descripción adicional disponible."}</p>
        </div>
      }
      seguimiento={<SeguimientoReporte estado={estado} datos={datosSeguimiento} />}
      informacionComplementaria={
        <InformacionComplementaria
          referencia={referencia}
          reportadoPor={informacionComplementaria?.reportadoPor ?? null}
        />
      }
      accionesFinales={
        <>
          {acciones}
          <DescargaReportePdf
            compacto
            reporte={datosPdf}
            accionCompartir={
              <button
                type="button"
                className="reporte-share-button"
                onClick={() =>
                  toast.info("¡Estamos preparando esta función!", {
                    description:
                      "Muy pronto podrás compartir los reportes de AlertaVereda mediante un enlace.",
                  })
                }
              >
                <Share2 size={17} aria-hidden="true" />
                Compartir enlace
              </button>
            }
          />
        </>
      }
    />
  );
}

function DetalleAdmin({
  reporte,
  estado,
  fotoUrl,
  antecedenteViaHistoricoPreview,
  navegacion,
  acciones,
}: ReporteDetalleAdminProps) {
  const categoria = categoriaPublicaParaAdmin(reporte.categoria);
  const etiquetaCategoria = categoria
    ? ETIQUETAS_CATEGORIA_PUBLICA[categoria]
    : "Categoría no disponible";
  const ubicacion = reporte.vereda_nombre ?? reporte.lugar;
  const rechazado = estado === "rechazado";
  const motivoDisponible = reporte.motivo_rechazo?.trim();

  return (
    <ReporteDetalleEstructura
      navegacion={navegacion}
      titulo={reporte.titulo}
      tituloId="reporte-detalle-admin-title"
      subtitulo={
        rechazado
          ? "Detalle administrativo de un reporte rechazado."
          : "Detalle administrativo de un reporte enviado para revisión."
      }
      clasificacion={
        <span className={`report-detail-category report-detail-category-${categoria ?? "otro"}`}>
          {etiquetaCategoria}
        </span>
      }
      insigniaEstado={
        <div className="report-detail-state-badges">
          {rechazado ? (
            <EstadoAdministrativoChip estado="rechazado" />
          ) : (
            <span className="report-detail-admin-state" data-state={estado}>
              {etiquetaEstadoAdmin(estado)}
            </span>
          )}
          {reporte.categoria === "via" && antecedenteViaHistoricoPreview && (
            <span
              className="report-detail-via-history"
              aria-label="Antecedente histórico: Afectada"
            >
              <ANTECEDENTE_VIA_HISTORICO_PREVIEW.Icon size={15} aria-hidden="true" />
              {ANTECEDENTE_VIA_HISTORICO_PREVIEW.label}
            </span>
          )}
        </div>
      }
      aviso={
        <aside className="report-detail-unverified" role="note">
          <TriangleAlert size={19} aria-hidden="true" />
          <div>
            <strong>{rechazado ? "Registro administrativo" : "Revisión de Superadmin"}</strong>
            <p>
              {rechazado
                ? "Este reporte fue rechazado; el estado público de las publicaciones no se altera desde esta ficha."
                : estado === "pendiente"
                  ? "Este reporte aún no ha sido verificado ni publicado para la comunidad."
                  : "El estado mostrado corresponde al registro administrativo del reporte."}
            </p>
          </div>
        </aside>
      }
      multimedia={
        <GaleriaEvidencias
          evidencias={
            fotoUrl
              ? [
                  {
                    id: "foto-admin",
                    tipo: "foto",
                    src: fotoUrl,
                    alt: `Evidencia fotográfica del reporte administrativo: ${reporte.titulo}`,
                  },
                ]
              : []
          }
          contexto={{
            vereda: reporte.vereda_nombre,
            tomadaEn: null,
            publicadaEn: reporte.created_at,
            coordenadas: null,
          }}
          contenidoSinEvidencia={
            <div className="report-detail-fallback-media">
              <ImageIcon size={42} strokeWidth={1.7} aria-hidden="true" />
              <p>Este reporte no tiene evidencia fotográfica adjunta.</p>
            </div>
          }
        />
      }
      notaMultimedia={
        fotoUrl ? "Evidencia visible únicamente dentro del contexto administrativo protegido." : ""
      }
      hechos={
        <>
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" /> Vereda o lugar
            </dt>
            <dd>{ubicacion ?? "Ubicación no disponible"}</dd>
          </div>
          <div>
            <dt>
              <CalendarDays size={16} aria-hidden="true" /> Fecha del reporte
            </dt>
            <dd>{formatearFechaDetalle(reporte.created_at) ?? "Fecha no disponible"}</dd>
          </div>
          {reporte.revisado_en && (
            <div>
              <dt>
                <Clock3 size={16} aria-hidden="true" /> Fecha de revisión
              </dt>
              <dd>{formatearFechaDetalle(reporte.revisado_en) ?? "Fecha no disponible"}</dd>
            </div>
          )}
        </>
      }
      descripcion={
        <>
          {rechazado && motivoDisponible && (
            <section className="report-detail-publication-info" aria-label="Motivo del rechazo">
              <div>
                <p className="reportes-eyebrow">Decisión administrativa</p>
                <h2>Motivo del rechazo</h2>
              </div>
              <p>{motivoDisponible}</p>
            </section>
          )}
          <div className="report-detail-description">
            <h2>Descripción</h2>
            <p>{reporte.descripcion || "No hay una descripción adicional disponible."}</p>
          </div>
        </>
      }
      notaUbicacion={
        <div className="report-detail-location-note">
          <Navigation size={18} aria-hidden="true" />
          <p>La ubicación se muestra desde el registro administrativo, sin inferir coordenadas.</p>
        </div>
      }
      accionesFinales={acciones ?? null}
    />
  );
}

function clasificacionPublica(
  categoria: MiVeredaCategoria | null,
  tipo?: string | null,
  clasificacionPreview?: readonly string[],
) {
  if (!categoria) {
    return (
      <ul className="report-detail-classification" aria-label="Clasificación del reporte">
        <li>Categoría no disponible</li>
      </ul>
    );
  }

  if (clasificacionPreview !== undefined) {
    return (
      <ul className="report-detail-classification" aria-label="Clasificación del reporte">
        {clasificacionPreview.map((nivel, indice) => (
          <li key={`${indice}-${nivel}`}>{nivel}</li>
        ))}
      </ul>
    );
  }

  const valorCatalogo = categoria === "aviso" ? "otro" : categoria;
  const categoriaCatalogo = categoriaConfig(valorCatalogo);
  const ruta =
    tipo && categoriaCatalogo ? rutaSubcategoria(categoriaCatalogo.subcategorias, tipo) : null;
  const niveles = [ETIQUETAS_CATEGORIA_PUBLICA[categoria], ...(ruta ?? [])];

  return (
    <ul className="report-detail-classification" aria-label="Clasificación del reporte">
      {niveles.map((nivel, indice) => (
        <li key={`${indice}-${nivel}`}>{nivel}</li>
      ))}
    </ul>
  );
}

function rutaSubcategoria(
  opciones: readonly ReporteSubcategoria[],
  id: string,
  antecesores: readonly string[] = [],
): string[] | null {
  for (const opcion of opciones) {
    const rutaActual = [...antecesores, opcion.label];
    if (opcion.id === id) return rutaActual;
    if (opcion.children) {
      const rutaEncontrada = rutaSubcategoria(opcion.children, id, rutaActual);
      if (rutaEncontrada) return rutaEncontrada;
    }
  }
  return null;
}

function formatearFechaDetalle(valor: string | null | undefined) {
  const limpio = valor?.trim();
  if (!limpio) return null;
  const partesFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpio);
  const fecha = new Date(partesFecha ? `${limpio}T12:00:00Z` : limpio);
  if (Number.isNaN(fecha.getTime())) return null;

  const opcionesFecha: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Bogota",
  };
  const fechaTexto = fecha.toLocaleDateString("es-CO", opcionesFecha);
  const tieneHora = /(?:T|\s)\d{2}:\d{2}(?::\d{2})?/.test(limpio);
  if (!tieneHora) return fechaTexto;

  const horaTexto = fecha.toLocaleTimeString("es-CO", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Bogota",
  });
  return `${fechaTexto} · ${horaTexto}`;
}

function etiquetaEstadoAdmin(estado: string) {
  if (estado === "pendiente") return "Pendiente de verificación";
  if (estado === "verificado") return "Verificado";
  if (estado === "rechazado") return "Rechazado";
  return estado.replaceAll("_", " ");
}

function categoriaPublicaParaAdmin(categoria: string): MiVeredaCategoria | null {
  if (
    categoria === "emergencia" ||
    categoria === "via" ||
    categoria === "servicio" ||
    categoria === "aviso"
  ) {
    return categoria;
  }
  return categoria === "otro" ? "aviso" : null;
}

function etiquetaCondicionVia(publicacion: MiVeredaPublicacion) {
  return etiquetaCondicionViaDe(publicacion) ?? "No disponible";
}

function etiquetaTipoServicio(publicacion: MiVeredaPublicacion) {
  return etiquetaTipoServicioDe(publicacion.tipo);
}

function etiquetaTipoAviso(publicacion: MiVeredaPublicacion) {
  return etiquetaTipoAvisoDe(publicacion.tipo) ?? "Tipo de aviso no disponible";
}

function DetalleLocal({ reporte, onVolver }: ReporteDetalleLocalProps) {
  const { datos } = reporte;
  const categoria = categoriaConfig(datos.categoria);
  const subcategoria = subcategoriaPorId(datos.categoria, datos.subcategoria);
  const territorio = territorioPorId(datos.territorioId);
  const titulo = subcategoria?.label ?? categoria?.label ?? "Reporte local";
  const categoriaVisual = datos.categoria === "otro" ? "aviso" : datos.categoria;
  const fecha = fechaHoraLocal(reporte.registradoEn);
  const ubicacion = ubicacionLocalValida(datos.ubicacion);
  const tipoLugar = datos.tipoLugar ? etiquetaTipoLugar(datos.tipoLugar) : null;
  const videosMencionados = datos.evidencias.filter(
    (evidencia) => evidencia.tipo === "video",
  ).length;
  const videosNoGuardados = Math.max(0, videosMencionados - reporte.videos.length);
  const motivoSinEvidencia = datos.sinEvidencia
    ? `${etiquetaMotivoSinEvidencia(datos.sinEvidencia.motivo)}${datos.sinEvidencia.detalle.trim() ? ` · ${datos.sinEvidencia.detalle}` : ""}`
    : null;
  const datosPdf = crearDatosReportePdfLocal({
    reporte,
    titulo,
    categoria: categoria?.label ?? datos.categoria ?? "Reporte",
    tipo: subcategoria?.label ?? null,
    fecha,
    vereda:
      [tipoLugar, territorio?.nombre ?? datos.territorioId].filter(Boolean).join(" · ") || null,
    referencia: datos.lugar.trim() || null,
    motivoSinEvidencia,
  });

  return (
    <ReporteDetalleEstructura
      navegacion={
        <button
          type="button"
          className="reportes-back-link border-0 bg-transparent p-0"
          style={{ fontFamily: "inherit", cursor: "pointer" }}
          onClick={onVolver}
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Volver a Mis reportes
        </button>
      }
      titulo={titulo}
      tituloId="reporte-detalle-local-title"
      subtitulo="Detalle de un reporte guardado localmente en este dispositivo."
      clasificacion={clasificacionPublica(categoriaVisual, datos.subcategoria)}
      insigniaEstado={
        <span className="mis-reportes-card-status" data-status={reporte.estado}>
          <Clock3 size={14} strokeWidth={2.2} aria-hidden="true" />
          {reporte.estado}
        </span>
      }
      aviso={
        <aside className="mis-reportes-local-note" role="note">
          <span className="mis-reportes-local-note-icon" aria-hidden="true">
            <Clock3 size={19} strokeWidth={2.1} />
          </span>
          <div>
            <strong>Registro local de este dispositivo</strong>
            <p>
              El estado mostrado es local y no confirma recepción, publicación ni revisión o
              verificación oficial del reporte.
            </p>
          </div>
        </aside>
      }
      multimedia={
        <>
          <FotografiasLocales reporte={reporte} />
          <VideosLocales reporte={reporte} />
        </>
      }
      notaMultimedia={notaEvidencias(reporte)}
      hechos={
        <>
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" /> Vereda o lugar
            </dt>
            <dd>
              {[tipoLugar, territorio?.nombre ?? datos.territorioId].filter(Boolean).join(" · ")}
            </dd>
          </div>
          <div>
            <dt>
              <CalendarDays size={16} aria-hidden="true" /> Fecha y hora
            </dt>
            <dd>{fecha}</dd>
          </div>
          <div>
            <dt>
              <Hash size={16} aria-hidden="true" /> Identificador local
            </dt>
            <dd>{reporte.id}</dd>
          </div>
          <div>
            <dt>
              <UserRound size={16} aria-hidden="true" /> Origen del reporte
            </dt>
            <dd>
              {reporte.origen === "jac"
                ? `JAC · ${reporte.identidadAdministrativa?.nombre ?? "Identidad no conservada en este registro anterior"}`
                : "Comunitario"}
            </dd>
          </div>
          {datos.nombre.trim() && (
            <div>
              <dt>
                <UserRound size={16} aria-hidden="true" /> Nombre al reportar
              </dt>
              <dd>{datos.nombre}</dd>
            </div>
          )}
          {datos.lugar.trim() && (
            <div>
              <dt>
                <Navigation size={16} aria-hidden="true" /> Referencia
              </dt>
              <dd>{datos.lugar}</dd>
            </div>
          )}
          {ubicacion && (
            <>
              <div>
                <dt>
                  <Navigation size={16} aria-hidden="true" /> Coordenadas
                </dt>
                <dd>
                  Latitud: {ubicacion.latitud.toFixed(5)} · Longitud:{" "}
                  {ubicacion.longitud.toFixed(5)}
                </dd>
              </div>
              {Number.isFinite(ubicacion.precision) && (
                <div>
                  <dt>Precisión aproximada</dt>
                  <dd>{Math.round(ubicacion.precision)} m</dd>
                </div>
              )}
            </>
          )}
          <div>
            <dt>
              <ImageIcon size={16} aria-hidden="true" /> Evidencias
            </dt>
            <dd>
              {reporte.fotografias.length} fotografía(s) procesada(s) y {reporte.videos.length}{" "}
              video(s) optimizado(s) guardado(s). Los archivos originales no se conservan.
            </dd>
          </div>
          {videosNoGuardados > 0 && (
            <div>
              <dt>Video de un registro anterior</dt>
              <dd>
                Este registro contiene los datos del video, pero el archivo no se guardó con la
                versión anterior del historial.
              </dd>
            </div>
          )}
          {datos.sinEvidencia && (
            <div>
              <dt>Motivo sin evidencia</dt>
              <dd>
                {etiquetaMotivoSinEvidencia(datos.sinEvidencia.motivo)}
                {datos.sinEvidencia.detalle.trim() ? ` · ${datos.sinEvidencia.detalle}` : ""}
              </dd>
            </div>
          )}
        </>
      }
      descripcion={
        datos.descripcion.trim() ? (
          <div className="report-detail-description">
            <h3>Descripción</h3>
            <p>{datos.descripcion}</p>
          </div>
        ) : undefined
      }
      notaUbicacion={
        ubicacion ? (
          <div className="report-detail-location-note">
            <Navigation size={18} aria-hidden="true" />
            <p>
              El mapa comunitario de AlertaVereda está en preparación. Estas coordenadas se muestran
              desde el historial local y no se envían a servicios de mapas externos.
            </p>
          </div>
        ) : undefined
      }
      accionesFinales={<DescargaReportePdf reporte={datosPdf} />}
    />
  );
}

function FotografiasLocales({ reporte }: { reporte: ReporteLocal }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [fotografiaAbiertaId, setFotografiaAbiertaId] = useState<string | null>(null);

  useEffect(() => {
    const urlsTemporales: Record<string, string> = {};
    if (typeof URL.createObjectURL === "function") {
      reporte.fotografias.forEach((foto) => {
        try {
          urlsTemporales[foto.evidenciaId] = URL.createObjectURL(foto.archivo);
        } catch {
          // El registro sigue en IndexedDB aunque esta sesión no pueda crear su vista temporal.
        }
      });
    }
    setUrls(urlsTemporales);
    return () => Object.values(urlsTemporales).forEach((url) => URL.revokeObjectURL(url));
  }, [reporte.fotografias]);

  const fotografiaSeleccionada = reporte.fotografias.find(
    (foto) => foto.evidenciaId === fotografiaAbiertaId,
  );
  const metadataSeleccionada = reporte.datos.evidencias.find(
    (evidencia) => evidencia.id === fotografiaAbiertaId,
  );
  const urlSeleccionada = fotografiaAbiertaId ? urls[fotografiaAbiertaId] : null;
  const evidenciaVisualizada = useMemo<ReporteEvidencia | null>(() => {
    if (!fotografiaSeleccionada || !urlSeleccionada) return null;
    return {
      id: fotografiaSeleccionada.evidenciaId,
      tipo: "foto",
      archivo: new File([fotografiaSeleccionada.archivo], "fotografia-procesada-local", {
        type: fotografiaSeleccionada.tipoMime,
      }),
      previewUrl: urlSeleccionada,
      fuente: metadataSeleccionada?.fuente ?? "galeria",
      procesamiento: fotografiaSeleccionada.procesamiento,
      dimensiones: metadataSeleccionada?.dimensiones ?? null,
      capturadaEn: metadataSeleccionada?.capturadaEn ?? null,
      incorporadaEn: metadataSeleccionada?.incorporadaEn ?? reporte.registradoEn,
    };
  }, [fotografiaSeleccionada, metadataSeleccionada, reporte.registradoEn, urlSeleccionada]);

  const primeraFotografia = reporte.fotografias[0];
  const primeraUrl = primeraFotografia ? urls[primeraFotografia.evidenciaId] : null;
  const otrasFotografias = reporte.fotografias.slice(1);

  return (
    <>
      {reporte.fotografias.length === 0 ? (
        reporte.videos.length === 0 ? (
          <div
            className="report-detail-fallback-media"
            role="img"
            aria-label="Este reporte no tiene fotografías procesadas"
          >
            <ImageIcon size={42} strokeWidth={1.7} aria-hidden="true" />
            <p>Este reporte no tiene fotografías procesadas guardadas.</p>
          </div>
        ) : null
      ) : primeraFotografia && primeraUrl ? (
        <>
          <div className="reporte-evidencia-frame">
            <button
              type="button"
              className="reporte-evidencia-trigger"
              style={{ cursor: "zoom-in" }}
              onClick={() => setFotografiaAbiertaId(primeraFotografia.evidenciaId)}
              aria-label="Ampliar fotografía 1"
            >
              <img
                src={primeraUrl}
                alt="Fotografía procesada del reporte guardado localmente"
                className="reporte-evidencia-photo"
                decoding="async"
              />
            </button>
          </div>
          {otrasFotografias.length > 0 && (
            <section
              className="mis-reportes-local-photos"
              aria-label="Otras fotografías procesadas"
            >
              <h3>Otras fotografías procesadas ({otrasFotografias.length})</h3>
              <div className="mis-reportes-local-photo-grid">
                {otrasFotografias.map((foto, index) => {
                  const url = urls[foto.evidenciaId];
                  return url ? (
                    <button
                      key={foto.evidenciaId}
                      type="button"
                      className="mis-reportes-local-photo"
                      aria-label={`Ampliar fotografía ${index + 2}`}
                      onClick={() => setFotografiaAbiertaId(foto.evidenciaId)}
                    >
                      <img src={url} alt="" />
                      <span>Ampliar foto {index + 2}</span>
                    </button>
                  ) : null;
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="report-detail-fallback-media" role="status">
          <ImageIcon size={42} strokeWidth={1.7} aria-hidden="true" />
          <p>Preparando las fotografías guardadas en este dispositivo…</p>
        </div>
      )}
      {evidenciaVisualizada && (
        <ReportarEvidencePreview
          evidencia={evidenciaVisualizada}
          onClose={() => setFotografiaAbiertaId(null)}
        />
      )}
    </>
  );
}

function VideosLocales({ reporte }: { reporte: ReporteLocal }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [videoAbiertoId, setVideoAbiertoId] = useState<string | null>(null);

  useEffect(() => {
    const urlsTemporales: Record<string, string> = {};
    if (typeof URL.createObjectURL === "function") {
      reporte.videos.forEach((video) => {
        try {
          urlsTemporales[video.evidenciaId] = URL.createObjectURL(video.archivo);
        } catch {
          // La evidencia permanece guardada aunque no pueda generarse una URL temporal.
        }
      });
    }
    setUrls(urlsTemporales);
    return () => Object.values(urlsTemporales).forEach((url) => URL.revokeObjectURL(url));
  }, [reporte.videos]);

  const videoSeleccionado = reporte.videos.find((video) => video.evidenciaId === videoAbiertoId);
  const metadataSeleccionada = reporte.datos.evidencias.find(
    (evidencia) => evidencia.id === videoAbiertoId,
  );
  const urlSeleccionada = videoAbiertoId ? urls[videoAbiertoId] : null;
  const evidenciaVisualizada = useMemo<ReporteEvidencia | null>(() => {
    if (!videoSeleccionado || !urlSeleccionada) return null;
    return {
      id: videoSeleccionado.evidenciaId,
      tipo: "video",
      archivo: new File([videoSeleccionado.archivo], "video-optimizado-local", {
        type: videoSeleccionado.tipoMime,
      }),
      previewUrl: urlSeleccionada,
      fuente: metadataSeleccionada?.fuente ?? "galeria",
      procesamiento: "procesada",
      dimensiones: metadataSeleccionada?.dimensiones ?? videoSeleccionado.dimensiones,
      capturadaEn: metadataSeleccionada?.capturadaEn ?? null,
      incorporadaEn: metadataSeleccionada?.incorporadaEn ?? reporte.registradoEn,
      duracionSegundos: videoSeleccionado.duracionSegundos,
    };
  }, [metadataSeleccionada, reporte.registradoEn, urlSeleccionada, videoSeleccionado]);

  return (
    <>
      {reporte.videos.length > 0 && (
        <section className="mis-reportes-local-photos" aria-label="Videos optimizados">
          <h3>Videos optimizados ({reporte.videos.length})</h3>
          <div className="mis-reportes-local-photo-grid">
            {reporte.videos.map((video, index) =>
              urls[video.evidenciaId] ? (
                <button
                  key={video.evidenciaId}
                  type="button"
                  className="mis-reportes-local-photo"
                  style={{ display: "grid", placeItems: "center", color: "var(--bosque)" }}
                  aria-label={`Reproducir video ${index + 1}`}
                  onClick={() => setVideoAbiertoId(video.evidenciaId)}
                >
                  <Video size={35} strokeWidth={1.8} aria-hidden="true" />
                  <span>Reproducir video {index + 1}</span>
                </button>
              ) : null,
            )}
          </div>
        </section>
      )}
      {evidenciaVisualizada && (
        <ReportarEvidencePreview
          evidencia={evidenciaVisualizada}
          onClose={() => setVideoAbiertoId(null)}
        />
      )}
    </>
  );
}

function notaEvidencias(reporte: ReporteLocal) {
  if (reporte.fotografias.length > 0 || reporte.videos.length > 0) {
    return "Las fotografías procesadas y los videos optimizados se conservan en IndexedDB de este dispositivo. Abre una evidencia para verla o reproducirla; los archivos originales no se guardan.";
  }
  if (reporte.datos.evidencias.length > 0) {
    return "El historial conserva los metadatos de evidencia, pero no hay archivos multimedia procesados guardados para mostrar.";
  }
  return "Este registro local no tiene fotografías o videos procesados guardados.";
}

function fechaHoraLocal(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha no disponible";
  return date.toLocaleString("es-CO", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ubicacionLocalValida(
  value: ReporteLocal["datos"]["ubicacion"],
): ReporteLocal["datos"]["ubicacion"] {
  if (!value) return null;
  if (
    !Number.isFinite(value.latitud) ||
    !Number.isFinite(value.longitud) ||
    value.latitud < -90 ||
    value.latitud > 90 ||
    value.longitud < -180 ||
    value.longitud > 180
  ) {
    return null;
  }
  return value;
}
