/**
 * Datos ficticios deterministas.
 *
 * Reglas:
 * - Fechas fijas (nunca relativas a "hoy"), para que los filtros temporales
 *   no cambien de resultado con el paso del tiempo.
 * - Textos realistas en español, con tildes y eñes.
 * - Sin datos personales: nombres inventados, sin teléfonos, sin ubicaciones
 *   reales y sin fotografías.
 */

export type CategoriaFicticia = "emergencia" | "via" | "servicio" | "aviso";
export type TablaFicticia = "emergencias" | "vias" | "servicios" | "avisos";

export type PublicacionFicticia = {
  publicacion_tabla: TablaFicticia;
  publicacion_id: string;
  vereda_id: string;
  categoria: CategoriaFicticia;
  titulo: string;
  descripcion: string | null;
  lugar: string | null;
  estado_operativo: string | null;
  resultado: string | null;
  cerrado_en: string | null;
  foto_url: string | null;
  fecha_evento: string | null;
  created_at: string;
  nivel: string | null;
  tipo: string | null;
  vereda_nombre: string | null;
};

export type VeredaFicticia = {
  id: string;
  nombre: string;
  activa: boolean;
};

export const VEREDAS_FICTICIAS: VeredaFicticia[] = [
  { id: "vereda-la-cascada", nombre: "La Cascada", activa: true },
  { id: "vereda-el-portento", nombre: "El Portento", activa: true },
  { id: "vereda-la-manga", nombre: "La Manga", activa: false },
];

export const PUBLICACIONES_FICTICIAS: PublicacionFicticia[] = [
  {
    publicacion_tabla: "emergencias",
    publicacion_id: "publicacion-emergencia-1",
    vereda_id: "vereda-la-cascada",
    categoria: "emergencia",
    titulo: "Deslizamiento en la vía a La Cascada",
    descripcion:
      "Caída de tierra tras la lluvia de anoche. La vía quedó parcialmente bloqueada y el paso es restringido.",
    lugar: "Sector La Quebrada",
    estado_operativo: "en atencion",
    resultado: null,
    cerrado_en: null,
    foto_url: null,
    fecha_evento: "2026-02-10T13:20:00-05:00",
    created_at: "2026-02-10T13:25:00Z",
    nivel: "alta",
    tipo: "deslizamiento",
    vereda_nombre: "La Cascada",
  },
  {
    publicacion_tabla: "vias",
    publicacion_id: "publicacion-via-1",
    vereda_id: "vereda-la-cascada",
    categoria: "via",
    titulo: "Hundimiento en el camino real hacia La Cascada",
    descripcion:
      "El terreno cedió en el borde del camino. Los vehículos pasan con dificultad y la comunidad pidió señalización.",
    lugar: "Camino real, kilómetro 2",
    estado_operativo: "verificado activo",
    resultado: null,
    cerrado_en: null,
    foto_url: null,
    fecha_evento: "2026-01-15T07:45:00-05:00",
    created_at: "2026-01-15T07:50:00Z",
    nivel: "media",
    tipo: "hundimiento",
    vereda_nombre: "La Cascada",
  },
  {
    publicacion_tabla: "avisos",
    publicacion_id: "publicacion-aviso-1",
    vereda_id: "vereda-el-portento",
    categoria: "aviso",
    titulo: "Jornada de vacunación canina y felina",
    descripcion:
      "La jornada será el sábado en la caseta comunal. Se atenderán mascotas de todas las veredas vecinas.",
    lugar: "Caseta comunal",
    estado_operativo: "activa",
    resultado: null,
    cerrado_en: null,
    foto_url: null,
    fecha_evento: "2026-03-01T09:00:00-05:00",
    created_at: "2026-03-01T09:10:00Z",
    nivel: "normal",
    tipo: "aviso_comunitario",
    vereda_nombre: "El Portento",
  },
  {
    // No debe aparecer en ninguna vista pública: el estado "rechazado" la
    // convierte en no pública y permite comprobar que el filtro del cliente
    // no se apoya ciegamente en lo que devuelve el servidor.
    publicacion_tabla: "servicios",
    publicacion_id: "publicacion-servicio-1",
    vereda_id: "vereda-la-manga",
    categoria: "servicio",
    titulo: "Falla de acueducto descartada por la JAC",
    descripcion: "La falla reportada no pudo verificarse y la solicitud fue rechazada.",
    lugar: null,
    estado_operativo: "rechazado",
    resultado: "rechazado",
    cerrado_en: null,
    foto_url: null,
    fecha_evento: "2026-03-05T16:00:00-05:00",
    created_at: "2026-03-05T16:05:00Z",
    nivel: "normal",
    tipo: "otro_servicio",
    vereda_nombre: "La Manga",
  },
];

export const TITULOS_PUBLICOS = [
  "Deslizamiento en la vía a La Cascada",
  "Hundimiento en el camino real hacia La Cascada",
  "Jornada de vacunación canina y felina",
] as const;

export const TITULO_NO_PUBLICO = "Falla de acueducto descartada por la JAC";
