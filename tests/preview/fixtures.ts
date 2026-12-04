import type { AdminRejectedReportDetail, AdminReportDetail } from "@/lib/admin-data";
import type { ReporteLocal } from "@/lib/reportar/local-history";
import type { MiVeredaPublicacion } from "@/lib/mi-vereda-cartelera";
import { TIPOS_SERVICIO } from "@/lib/servicios-publicos";
import evidenciaHorizontalDos from "./assets/evidencia-horizontal-2.svg?url";
import evidenciaHorizontalPng from "./assets/evidencia-horizontal.png?url";
import evidenciaHorizontalDosPng from "./assets/evidencia-horizontal-2.png?url";
import evidenciaVerticalPng from "./assets/evidencia-vertical.png?url";
import evidenciaHorizontalPngInline from "./assets/evidencia-horizontal.png?inline";
import evidenciaVerticalPngInline from "./assets/evidencia-vertical.png?inline";
import videoSintetico from "./assets/evidencia-video-sintetica.mp4?url";
import videoSinteticoVertical from "./assets/evidencia-video-sintetica-vertical.mp4?url";

/** Marcador exclusivo del arnés; el build normal no debe incluirlo. */
export const AV_PREVIEW_ONLY_MARKER = "AV_PREVIEW_FIXTURE_ONLY_2026_11_28";

export const evidenciasPreview = {
  fotos: [
    {
      id: "foto-horizontal-1",
      tipo: "foto" as const,
      src: evidenciaHorizontalPng,
      alt: "Ilustración sintética horizontal de un camino rural",
    },
    {
      id: "foto-vertical",
      tipo: "foto" as const,
      src: evidenciaVerticalPng,
      alt: "Ilustración sintética vertical de un camino rural",
    },
    {
      id: "foto-horizontal-2",
      tipo: "foto" as const,
      src: evidenciaHorizontalDosPng,
      alt: "Segunda ilustración sintética horizontal del camino rural",
    },
  ],
  video: {
    id: "video-sintetico-4s",
    tipo: "video" as const,
    src: videoSintetico,
    poster: evidenciaHorizontalDos,
    alt: "Video sintético de cuatro segundos para probar el reproductor",
    duracionSegundos: 4,
  },
  videoVertical: {
    id: "video-sintetico-vertical-4s",
    tipo: "video" as const,
    src: videoSinteticoVertical,
    poster: evidenciaVerticalPng,
    alt: "Video vertical sintético de cuatro segundos para probar el visor",
    duracionSegundos: 4,
  },
};

export const fixturePublica: MiVeredaPublicacion = {
  publicacion_tabla: "vias",
  publicacion_id: "fixture-publicacion-no-persistida",
  vereda_id: "fixture-vereda-no-persistida",
  categoria: "via",
  titulo: "Derrumbe en el camino hacia La Clara",
  descripcion:
    "Se observa tierra y algunas piedras sobre un tramo del camino rural. Esta descripción es ficticia y solo sirve para revisar la jerarquía visual.",
  lugar: "Tramo alto, cerca de la escuela",
  estado_operativo: "verificado y activo",
  resultado: null,
  cerrado_en: null,
  foto_url: evidenciaHorizontalPng,
  fecha_evento: "2026-11-25T13:30:00-05:00",
  created_at: "2026-11-25T14:20:00-05:00",
  nivel: "precaucion",
  tipo: "derrumbe_via",
  vereda_nombre: "La Clara",
};

/** Escenarios ficticios por cada código reconocido por el catálogo público de Servicios. */
export const fixturesServiciosPublicos: readonly MiVeredaPublicacion[] = TIPOS_SERVICIO.map(
  ({ id, label }) => ({
    ...fixturePublica,
    publicacion_tabla: "servicios",
    publicacion_id: `fixture-servicio-${id}-no-persistida`,
    categoria: "servicio",
    titulo: `${label} · La Clara`,
    estado_operativo: "verificado y activo",
    tipo: id,
  }),
);

/** Sólo se monta en el laboratorio; no consulta ni modifica el servicio administrativo. */
export const fixtureSuperadmin = {
  id: "fixture-superadmin-no-persistida",
  categoria: "via",
  titulo: "Derrumbe en el camino hacia La Clara",
  descripcion:
    "Ficha sintética de solo presentación para comprobar que el contexto Superadmin conserva su aviso administrativo.",
  estado: "pendiente",
  created_at: "2026-11-25T14:20:00-05:00",
  revisado_en: null,
  vereda_id: "fixture-vereda-no-persistida",
  lugar: "Tramo alto, cerca de la escuela",
  foto_url: evidenciaHorizontalPng,
  nivel: "precaucion",
  publicacion_id: null,
  publicacion_tabla: "vias",
  vereda_nombre: "La Clara",
  motivo_rechazo: null,
} satisfies AdminReportDetail;

/** Reporte rechazado sintético para revisar el contexto administrativo de historial. */
export const fixtureSuperadminRechazado = {
  id: "fixture-reporte-rechazado-no-persistido",
  categoria: "via",
  titulo: "Reporte de prueba rechazado",
  descripcion:
    "Ficha ficticia para comprobar el detalle de un reporte rechazado sin consultar el historial real.",
  created_at: "2026-11-25T14:20:00-05:00",
  revisado_en: "2026-11-26T09:10:00-05:00",
  vereda_id: "fixture-vereda-no-persistida",
  lugar: "Tramo alto, cerca de la escuela",
  foto_url: evidenciaHorizontalPng,
  nivel: "precaucion",
  vereda_nombre: "La Clara",
  motivo_rechazo: "Fixture sintética de rechazo para revisar la presentación administrativa.",
} satisfies AdminRejectedReportDetail;

export const fixturePublicacionCerrada: MiVeredaPublicacion = {
  ...fixturePublica,
  estado_operativo: "solucionado",
  resultado: "solucionado",
  cerrado_en: "2026-11-28T16:10:00-05:00",
};

function blobDesdeDataUrl(dataUrl: string): Blob {
  const [cabecera, contenido] = dataUrl.split(",", 2);
  const tipoMime = /^data:([^;]+);base64$/.exec(cabecera ?? "")?.[1];
  if (!tipoMime || !contenido) throw new Error("La fixture PNG local no es un data URL válido.");
  const binario = atob(contenido);
  const bytes = new Uint8Array(binario.length);
  for (let indice = 0; indice < binario.length; indice += 1) {
    bytes[indice] = binario.charCodeAt(indice);
  }
  return new Blob([bytes], { type: tipoMime });
}

const fotografiasLocalSinteticas = [
  {
    evidenciaId: "fixture-local-foto-horizontal",
    contenidoPngDataUrl: evidenciaHorizontalPngInline,
    dimensiones: { width: 960, height: 540 },
  },
  {
    evidenciaId: "fixture-local-foto-vertical",
    contenidoPngDataUrl: evidenciaVerticalPngInline,
    dimensiones: { width: 540, height: 960 },
  },
].map(({ evidenciaId, contenidoPngDataUrl, dimensiones }) => {
  const archivo = blobDesdeDataUrl(contenidoPngDataUrl);
  return {
    evidenciaId,
    archivo,
    tipoMime: "image/png",
    tamanoBytes: archivo.size,
    procesamiento: "procesada" as const,
    metadata: {
      id: evidenciaId,
      tipo: "foto" as const,
      fuente: "galeria" as const,
      procesamiento: "procesada" as const,
      dimensiones,
      capturadaEn: null,
      incorporadaEn: "2026-11-25T14:20:00-05:00",
    },
  };
});

/** Registro sintético en memoria: nunca abre IndexedDB ni crea URLs remotas. */
export const fixtureLocal: ReporteLocal = {
  version: 3,
  id: "AV-PREVIEW-LOCAL-NO-PERSISTIDO",
  registradoEn: "2026-11-25T14:20:00-05:00",
  estado: "En revisión",
  origen: "comunitario",
  modo: "local-preview",
  publicId: null,
  datos: {
    categoria: "via",
    subcategoria: "derrumbe_via",
    subcategoriaPadre: null,
    veredaId: null,
    tipoLugar: "vereda",
    territorioId: "la-clara-vereda",
    territorioPadreId: "la-clara",
    descripcion:
      "Registro de prueba guardado solo como objeto en memoria para revisar el contexto local.",
    lugar: "Tramo alto, cerca de la escuela",
    ubicacionEstado: "no-disponible",
    nombre: "",
    ubicacion: null,
    evidencias: fotografiasLocalSinteticas.map((foto) => foto.metadata),
    sinEvidencia: null,
  },
  fotografias: fotografiasLocalSinteticas.map(({ metadata: _metadata, ...foto }) => foto),
  videos: [],
};
