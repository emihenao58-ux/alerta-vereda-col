import { CalendarDays, Check, Circle, CircleDot } from "lucide-react";
import type { EstadoPublico } from "@/lib/reportes-publicos";

type EstadoVisualHito = "evento" | "actual" | "sin-dato";
type PeriodoAtencion = "actual" | "historica";

type FechaSeguimientoFormateada = {
  escritorio: string;
  numerica: string;
  hora: string | null;
};

export type DatosSeguimientoPresentacion = {
  reportadoEn: string | null;
  /** Se conserva para el futuro; «En revisión» nunca presenta fecha u hora. */
  revisadoEn?: string | null;
  verificadoEn?: string | null;
  cerradoEn?: string | null;
  atencion?: { periodo: PeriodoAtencion; fecha?: string | null } | null;
  etiquetaFinal?: string;
};

type SeguimientoReporteProps = {
  estado: EstadoPublico;
  datos: DatosSeguimientoPresentacion;
};

const HITOS = ["Reportado", "En revisión", "Verificado y activo"] as const;

export function SeguimientoReporte({ estado, datos }: SeguimientoReporteProps) {
  const etiquetaFinal = datos.etiquetaFinal?.trim() || "Verificado y solucionado";
  const fechaReporte = formatearFechaSeguimiento(datos.reportadoEn);
  const fechaVerificacion = formatearFechaSeguimiento(datos.verificadoEn);
  const fechaCierre =
    estado === "verificado_solucionado" ? formatearFechaSeguimiento(datos.cerradoEn) : null;
  const etiquetas = [...HITOS, etiquetaFinal];
  const fechas = [fechaReporte, null, fechaVerificacion, fechaCierre];
  const estados = estadosVisiblesDe(estado);
  const anotacionAtencion = anotacionDe(estado, datos.atencion);
  const fechaAtencion = formatearFechaSeguimiento(anotacionAtencion?.fecha);

  return (
    <section className="reporte-seguimiento" aria-labelledby="reporte-seguimiento-title">
      <div className="reporte-seguimiento-heading">
        <h2 id="reporte-seguimiento-title">Seguimiento del reporte</h2>
      </div>

      <div className={`reporte-seguimiento-track${anotacionAtencion ? " has-attention" : ""}`}>
        {anotacionAtencion && (
          <div className="reporte-seguimiento-annotation-row">
            <aside
              className={`reporte-seguimiento-attention is-${anotacionAtencion.periodo}`}
              aria-label={
                anotacionAtencion.periodo === "actual"
                  ? "Estado actual: En atención"
                  : "Anotación histórica acreditada: En atención"
              }
              aria-current={anotacionAtencion.periodo === "actual" ? "step" : undefined}
              role="note"
            >
              <span className="reporte-seguimiento-attention-copy">
                <strong>En atención</strong>
                {fechaAtencion && (
                  <FechaSeguimiento
                    valor={anotacionAtencion.fecha}
                    fecha={fechaAtencion}
                    icono={false}
                  />
                )}
              </span>
              <span className="reporte-seguimiento-attention-connector" aria-hidden="true" />
            </aside>
          </div>
        )}

        <ol
          className="reporte-seguimiento-steps"
          aria-label="Cuatro hitos; los que no tienen transición acreditada permanecen pendientes"
        >
          {etiquetas.map((etiqueta, indice) => {
            const estadoVisual = estados[indice] ?? "sin-dato";
            const fecha = fechas[indice];
            const valorFecha =
              indice === 0
                ? datos.reportadoEn
                : indice === 2
                  ? datos.verificadoEn
                  : indice === 3
                    ? datos.cerradoEn
                    : null;
            const labelAccesible =
              estadoVisual === "actual"
                ? `${etiqueta}: estado actual`
                : estadoVisual === "evento"
                  ? `${etiqueta}: evento acreditado`
                  : `${etiqueta}: hito sin transición acreditada`;

            return (
              <li
                key={`${indice}-${etiqueta}`}
                className={`reporte-seguimiento-step is-${estadoVisual}`}
                aria-current={estadoVisual === "actual" ? "step" : undefined}
                aria-label={labelAccesible}
              >
                <span className="reporte-seguimiento-marker" aria-hidden="true">
                  {estadoVisual === "evento" ? (
                    <Check size={15} strokeWidth={2.6} />
                  ) : estadoVisual === "actual" ? (
                    <CircleDot size={17} strokeWidth={2.3} />
                  ) : (
                    <Circle size={15} strokeWidth={1.8} />
                  )}
                </span>
                <span className="reporte-seguimiento-label">{etiqueta}</span>
                {fecha && valorFecha && <FechaSeguimiento valor={valorFecha} fecha={fecha} />}
              </li>
            );
          })}
        </ol>
      </div>

      {estado === "cerrado_sin_solucion" && (
        <p className="reporte-seguimiento-note">
          El cierre indicado no acredita que el reporte haya sido solucionado.
        </p>
      )}
      {estado === "no_clasificado" && (
        <p className="reporte-seguimiento-note">
          El estado disponible no se puede ubicar en estos hitos de seguimiento.
        </p>
      )}
    </section>
  );
}

function estadosVisiblesDe(estado: EstadoPublico): EstadoVisualHito[] {
  const verificacionAcreditada =
    estado === "verificado_activo" ||
    estado === "en_atencion" ||
    estado === "verificado_solucionado";

  return [
    "evento",
    estado === "en_revision" ? "actual" : "sin-dato",
    estado === "verificado_activo" ? "actual" : verificacionAcreditada ? "evento" : "sin-dato",
    estado === "verificado_solucionado" ? "actual" : "sin-dato",
  ];
}

function anotacionDe(
  estado: EstadoPublico,
  atencion: DatosSeguimientoPresentacion["atencion"],
): { periodo: PeriodoAtencion; fecha?: string | null } | null {
  if (estado === "en_atencion") {
    return atencion ? { ...atencion, periodo: "actual" } : { periodo: "actual" };
  }
  if (estado === "verificado_solucionado" && atencion) {
    return { ...atencion, periodo: "historica" };
  }
  return null;
}

function FechaSeguimiento({
  valor,
  fecha,
  icono = true,
}: {
  valor: string | null | undefined;
  fecha: FechaSeguimientoFormateada;
  icono?: boolean;
}) {
  return (
    <time className="reporte-seguimiento-date" dateTime={valor ?? undefined}>
      {icono && (
        <CalendarDays className="reporte-seguimiento-date-icon" size={13} aria-hidden="true" />
      )}
      <span className="reporte-seguimiento-date-desktop">{fecha.escritorio}</span>
      <span className="reporte-seguimiento-date-mobile">
        <span>{fecha.numerica}</span>
        {fecha.hora && <span>{fecha.hora}</span>}
      </span>
    </time>
  );
}

function formatearFechaSeguimiento(
  valor: string | null | undefined,
): FechaSeguimientoFormateada | null {
  const limpio = valor?.trim();
  if (!limpio) return null;
  const fechaSoloDia = /^(\d{4})-(\d{2})-(\d{2})$/.test(limpio);
  const fecha = new Date(fechaSoloDia ? `${limpio}T12:00:00Z` : limpio);
  if (Number.isNaN(fecha.getTime())) return null;

  const partesFecha = new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Bogota",
  }).formatToParts(fecha);
  const dia = partesFecha.find((parte) => parte.type === "day")?.value ?? "";
  const mes = (partesFecha.find((parte) => parte.type === "month")?.value ?? "").replace(/\.$/, "");
  const anio = partesFecha.find((parte) => parte.type === "year")?.value ?? "";
  const numeroMes = new Intl.DateTimeFormat("es-CO", {
    month: "2-digit",
    timeZone: "America/Bogota",
  }).format(fecha);
  const textoHora = /(?:T|\s)\d{2}:\d{2}(?::\d{2})?/.test(limpio)
    ? new Intl.DateTimeFormat("es-CO", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/Bogota",
      }).format(fecha)
    : null;
  const textoFechaLarga = `${dia} ${mes}. ${anio}`;

  return {
    escritorio: textoHora ? `${textoFechaLarga} · ${textoHora}` : textoFechaLarga,
    numerica: `${dia}/${numeroMes}/${anio}`,
    hora: textoHora,
  };
}
