import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ImageOff, Maximize2, Play, Video, X } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  FotoEvidenciaPublica,
  VideoEvidenciaPublica,
} from "@/components/reportes/evidencia-publica";

export type EvidenciaDetalle = {
  id: string;
  tipo: "foto" | "video";
  src: string;
  alt: string;
  poster?: string;
  duracionSegundos?: number;
};

type ContextoEvidenciaDetalle = {
  vereda: string | null;
  tomadaEn: string | null;
  publicadaEn: string | null;
  coordenadas: { latitud: number; longitud: number } | null;
};

type GaleriaEvidenciasProps = {
  evidencias: readonly EvidenciaDetalle[];
  contexto: ContextoEvidenciaDetalle;
  emergenciaSinVerificar?: boolean;
  contenidoSinEvidencia: ReactNode;
};

type OrientacionFoto = "horizontal" | "vertical" | "cuadrada";

export function GaleriaEvidencias({
  evidencias,
  contexto,
  emergenciaSinVerificar = false,
  contenidoSinEvidencia,
}: GaleriaEvidenciasProps) {
  const [api, setApi] = useState<CarouselApi>();
  const [indiceActivo, setIndiceActivo] = useState(0);
  const [orientacionesFoto, setOrientacionesFoto] = useState<Record<string, OrientacionFoto>>({});
  const asignarApi = useCallback((carouselApi: CarouselApi) => setApi(carouselApi), []);
  const registrarOrientacion = useCallback((id: string, ancho: number, alto: number) => {
    if (ancho <= 0 || alto <= 0) return;
    const relacion = ancho / alto;
    const orientacion: OrientacionFoto =
      relacion < 0.9 ? "vertical" : relacion > 1.1 ? "horizontal" : "cuadrada";
    setOrientacionesFoto((actuales) =>
      actuales[id] === orientacion ? actuales : { ...actuales, [id]: orientacion },
    );
  }, []);

  useEffect(() => {
    if (!api) return;
    const actualizarIndice = () => setIndiceActivo(api.selectedScrollSnap());
    actualizarIndice();
    api.on("select", actualizarIndice);
    api.on("reInit", actualizarIndice);
    return () => {
      api.off("select", actualizarIndice);
      api.off("reInit", actualizarIndice);
    };
  }, [api]);

  if (evidencias.length === 0) {
    return <div className="reporte-evidencias-empty">{contenidoSinEvidencia}</div>;
  }

  if (evidencias.length === 1) {
    const evidencia = evidencias[0];
    if (!evidencia) return null;
    return (
      <>
        <div
          className="reporte-evidencias-gallery reporte-evidencias-gallery-single"
          data-count="1"
        >
          <EvidenciaItem
            evidencia={evidencia}
            contexto={contexto}
            emergenciaSinVerificar={emergenciaSinVerificar}
            posicion={1}
            onImageLoad={(ancho, alto) => registrarOrientacion(evidencia.id, ancho, alto)}
          />
        </div>
        <TextoAyuda evidencia={evidencia} />
      </>
    );
  }

  const soloTresFotos =
    evidencias.length === 3 && evidencias.every((evidencia) => evidencia.tipo === "foto");
  const orientaciones = evidencias.map((evidencia) => orientacionesFoto[evidencia.id]);
  const mosaicoVertical =
    soloTresFotos &&
    orientaciones.filter((orientacion) => orientacion === "vertical").length === 1 &&
    orientaciones.filter((orientacion) => orientacion === "horizontal").length === 2;
  const evidenciaActiva = evidencias[indiceActivo] ?? evidencias[0];

  return (
    <Carousel
      className="reporte-evidencias-gallery reporte-evidencias-carousel"
      aria-label="Galería de evidencias del reporte"
      opts={{ align: "start", loop: false }}
      setApi={asignarApi}
    >
      <CarouselContent
        className={`reporte-evidencias-track${mosaicoVertical ? " has-oriented-three-photo-layout" : ""}`}
        data-count={evidencias.length}
      >
        {evidencias.map((evidencia, index) => (
          <CarouselItem
            key={evidencia.id}
            className="reporte-evidencias-slide"
            data-evidence-type={evidencia.tipo}
            data-photo-orientation={
              evidencia.tipo === "foto" ? orientacionesFoto[evidencia.id] : undefined
            }
            onPointerEnter={() => setIndiceActivo(index)}
            onFocusCapture={() => setIndiceActivo(index)}
          >
            <EvidenciaItem
              evidencia={evidencia}
              contexto={contexto}
              emergenciaSinVerificar={emergenciaSinVerificar}
              posicion={index + 1}
              onImageLoad={(ancho, alto) => registrarOrientacion(evidencia.id, ancho, alto)}
            />
          </CarouselItem>
        ))}
      </CarouselContent>

      <div className="reporte-evidencias-carousel-controls" aria-label="Navegación de evidencias">
        <button
          type="button"
          className="reporte-evidencias-carousel-button"
          aria-label="Evidencia anterior"
          disabled={!api?.canScrollPrev()}
          onClick={() => api?.scrollPrev()}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <span
          className="reporte-evidencias-carousel-position"
          aria-live="polite"
          aria-atomic="true"
        >
          Evidencia {indiceActivo + 1} de {evidencias.length}
        </span>
        <button
          type="button"
          className="reporte-evidencias-carousel-button"
          aria-label="Evidencia siguiente"
          disabled={!api?.canScrollNext()}
          onClick={() => api?.scrollNext()}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      {evidenciaActiva && <TextoAyuda evidencia={evidenciaActiva} />}
    </Carousel>
  );
}

function TextoAyuda({ evidencia }: { evidencia: EvidenciaDetalle }) {
  const esFoto = evidencia.tipo === "foto";
  return (
    <p className="reporte-evidencias-helper" aria-live="polite">
      {esFoto ? (
        <>
          <span className="reporte-evidencias-helper-touch">Toca la imagen para ampliarla.</span>
          <span className="reporte-evidencias-helper-pointer">
            Haz clic en la imagen para ampliarla.
          </span>
        </>
      ) : (
        <>
          <span className="reporte-evidencias-helper-touch">Toca el video para reproducirlo.</span>
          <span className="reporte-evidencias-helper-pointer">
            Haz clic en el video para reproducirlo.
          </span>
        </>
      )}
    </p>
  );
}

function EvidenciaItem({
  evidencia,
  contexto,
  emergenciaSinVerificar,
  posicion,
  onImageLoad,
}: {
  evidencia: EvidenciaDetalle;
  contexto: ContextoEvidenciaDetalle;
  emergenciaSinVerificar: boolean;
  posicion: number;
  onImageLoad?: (naturalWidth: number, naturalHeight: number) => void;
}) {
  const [errorImagen, setErrorImagen] = useState(false);

  if (evidencia.tipo === "foto") {
    if (errorImagen) {
      return (
        <div className="reporte-evidencia-unavailable" role="status">
          <ImageOff size={28} aria-hidden="true" />
          <span>No se pudo cargar la fotografía {posicion}.</span>
        </div>
      );
    }

    return (
      <div className="reporte-evidencias-item reporte-evidencias-photo-item">
        <FotoEvidenciaPublica
          src={emergenciaSinVerificar ? null : evidencia.src}
          alt={evidencia.alt}
          contexto={contexto}
          emergenciaSinVerificar={emergenciaSinVerificar}
          compacta
          onImageError={() => setErrorImagen(true)}
          {...(onImageLoad ? { onImageLoad } : {})}
        />
        <span className="reporte-evidencias-item-label" aria-hidden="true">
          Fotografía {posicion}
        </span>
      </div>
    );
  }

  return (
    <VideoEvidenciaBajoDemanda evidencia={evidencia} contexto={contexto} posicion={posicion} />
  );
}

function VideoEvidenciaBajoDemanda({
  evidencia,
  contexto,
  posicion,
}: {
  evidencia: EvidenciaDetalle;
  contexto: ContextoEvidenciaDetalle;
  posicion: number;
}) {
  const [solicitoReproductor, setSolicitoReproductor] = useState(false);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const [errorVideo, setErrorVideo] = useState(false);
  const [intentoVideo, setIntentoVideo] = useState(0);
  const [tiempoInicialVisor, setTiempoInicialVisor] = useState(0);
  const [mostrarCierreVisor, setMostrarCierreVisor] = useState(true);
  const inlineVideoRef = useRef<HTMLVideoElement>(null);
  const modalVideoRef = useRef<HTMLVideoElement>(null);
  const visorContentRef = useRef<HTMLDivElement>(null);
  const temporizadorCierreRef = useRef<number | null>(null);
  const interaccionTecladoVisorRef = useRef(false);
  const focoAlCerrarVisorRef = useRef<HTMLButtonElement | null>(null);
  const duracion = evidencia.duracionSegundos;

  function detenerTemporizadorCierre() {
    if (temporizadorCierreRef.current !== null) {
      window.clearTimeout(temporizadorCierreRef.current);
      temporizadorCierreRef.current = null;
    }
  }

  function programarOcultacionCierre() {
    detenerTemporizadorCierre();
    temporizadorCierreRef.current = window.setTimeout(() => {
      const video = modalVideoRef.current;
      const focoEnVisor = visorContentRef.current?.contains(document.activeElement) ?? false;
      if (
        video &&
        !video.paused &&
        !video.ended &&
        !(focoEnVisor && interaccionTecladoVisorRef.current)
      ) {
        setMostrarCierreVisor(false);
      }
    }, 2800);
  }

  function revelarCierreVisor() {
    setMostrarCierreVisor(true);
    if (modalVideoRef.current && !modalVideoRef.current.paused) programarOcultacionCierre();
  }

  function manejarPunteroVisor() {
    interaccionTecladoVisorRef.current = false;
    revelarCierreVisor();
  }

  function solicitarReproductor() {
    setErrorVideo(false);
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 801px)").matches) {
      setVisorAbierto(true);
      return;
    }
    setSolicitoReproductor(true);
  }

  function cambiarEstadoVisor(abierto: boolean) {
    if (abierto) {
      inlineVideoRef.current?.pause();
      setErrorVideo(false);
      setMostrarCierreVisor(true);
      setVisorAbierto(true);
      return;
    }
    detenerTemporizadorCierre();
    modalVideoRef.current?.pause();
    setMostrarCierreVisor(true);
    setVisorAbierto(false);
  }

  function cerrarReproductorMovil() {
    inlineVideoRef.current?.pause();
    setSolicitoReproductor(false);
    setErrorVideo(false);
  }

  function reintentarVideoEnLinea() {
    setErrorVideo(false);
    setSolicitoReproductor(false);
  }

  function reintentarVideoAmpliado() {
    modalVideoRef.current?.pause();
    setErrorVideo(false);
    setIntentoVideo((actual) => actual + 1);
  }

  return (
    <>
      <div
        className={`reporte-evidencias-item reporte-evidencias-video-item${solicitoReproductor ? " is-requested" : ""}`}
      >
        {!solicitoReproductor ? (
          <button
            type="button"
            className="reporte-evidencias-video-request"
            aria-label={`Abrir reproductor de video ${posicion}${duracion ? `, duración ${duracion} segundos` : ""}`}
            onClick={(event) => {
              focoAlCerrarVisorRef.current = event.currentTarget;
              solicitarReproductor();
            }}
          >
            {evidencia.poster ? <img src={evidencia.poster} alt="" loading="lazy" /> : null}
            <span className="reporte-evidencias-video-play" aria-hidden="true">
              <Play size={22} fill="currentColor" />
            </span>
            <span className="reporte-evidencias-video-caption">
              Video {duracion ? `· ${duracion} s` : ""} · abrir reproductor
            </span>
          </button>
        ) : (
          <>
            <div className="reporte-evidencias-video-toolbar">
              <span>Video {duracion ? `· ${duracion} s` : ""}</span>
              <div className="reporte-evidencias-video-toolbar-actions">
                <button
                  type="button"
                  className="reporte-evidencias-video-expand"
                  aria-label={`Ampliar video ${posicion}`}
                  onClick={(event) => {
                    focoAlCerrarVisorRef.current = event.currentTarget;
                    setTiempoInicialVisor(inlineVideoRef.current?.currentTime ?? 0);
                    cambiarEstadoVisor(true);
                  }}
                >
                  <Maximize2 size={17} aria-hidden="true" />
                  <span>Ampliar</span>
                </button>
                <button
                  type="button"
                  aria-label="Cerrar reproductor de video"
                  onClick={cerrarReproductorMovil}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            {errorVideo ? (
              <div className="reporte-evidencia-unavailable" role="alert">
                <Video size={28} aria-hidden="true" />
                <span>No se pudo cargar el video {posicion}.</span>
                <button type="button" onClick={reintentarVideoEnLinea}>
                  Volver a intentar
                </button>
              </div>
            ) : (
              <VideoEvidenciaPublica
                src={evidencia.src}
                contexto={contexto}
                {...(evidencia.poster ? { poster: evidencia.poster } : {})}
                preload="none"
                ocultarContexto
                videoRef={inlineVideoRef}
                onError={() => setErrorVideo(true)}
              />
            )}
          </>
        )}
      </div>

      <Dialog open={visorAbierto} onOpenChange={cambiarEstadoVisor}>
        <DialogContent
          className="reporte-video-dialog"
          ref={visorContentRef}
          onPointerDownCapture={manejarPunteroVisor}
          onKeyDownCapture={(event) => {
            if (["Tab", "Enter", " "].includes(event.key) || event.key.startsWith("Arrow")) {
              interaccionTecladoVisorRef.current = true;
            }
          }}
          onFocusCapture={() => setMostrarCierreVisor(true)}
          onBlurCapture={programarOcultacionCierre}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focoAlCerrarVisorRef.current?.focus();
          }}
        >
          <DialogTitle className="reporte-video-dialog-title">Video de evidencia</DialogTitle>
          <DialogClose asChild>
            <button
              type="button"
              className={`reporte-video-dialog-close${mostrarCierreVisor ? "" : " is-hidden"}`}
              aria-label="Cerrar video"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </DialogClose>
          <div className="reporte-video-dialog-media">
            {errorVideo ? (
              <div className="reporte-evidencia-unavailable" role="alert">
                <Video size={28} aria-hidden="true" />
                <span>No se pudo cargar el video {posicion}.</span>
                <button type="button" onClick={reintentarVideoAmpliado}>
                  Volver a intentar
                </button>
              </div>
            ) : (
              <VideoEvidenciaPublica
                key={intentoVideo}
                src={evidencia.src}
                contexto={contexto}
                {...(evidencia.poster ? { poster: evidencia.poster } : {})}
                preload="none"
                videoRef={modalVideoRef}
                currentTimeInicial={tiempoInicialVisor}
                onPlaybackChange={(playing) => {
                  if (playing) {
                    setMostrarCierreVisor(true);
                    programarOcultacionCierre();
                  } else {
                    detenerTemporizadorCierre();
                    setMostrarCierreVisor(true);
                  }
                }}
                onError={() => setErrorVideo(true)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
