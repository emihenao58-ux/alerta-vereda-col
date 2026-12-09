import type {
  AccionAdministrativa,
  AdministradorVista,
  AsignacionAdministrativaVista,
  CoberturaVeredaVista,
  DatosAdministradores,
  EstadoCuentaAdministrativa,
  FiltrosAdministradores,
  FiltroCobertura,
  HitoTimelineAdministrativo,
  OrdenCobertura,
  RelacionTerritorialAnomala,
  ResultadoPaginacion,
  TipoEventoAdministrativo,
} from "./types";

export function normalizarTextoAdministrador(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CO")
    .trim();
}

export function construirTimelineAdministrativo(
  administrador: AdministradorVista,
): HitoTimelineAdministrativo[] {
  const aprobacion = administrador.historial.find((evento) => evento.tipo === "aprobada") ?? null;
  const fechaAprobacion = aprobacion?.fecha ?? administrador.fechaAprobacion;
  const fechaAprobacionMs = Date.parse(fechaAprobacion);
  const veredaInicialId = aprobacion?.veredaId ?? null;
  const fechasAccionesPosteriores = administrador.historial
    .filter(
      (evento) =>
        evento.tipo === "reasignada" ||
        evento.tipo === "suspendida" ||
        evento.tipo === "reactivada" ||
        evento.tipo === "retirada",
    )
    .map((evento) => Date.parse(evento.fecha))
    .filter(
      (fecha) =>
        Number.isFinite(fecha) &&
        (!Number.isFinite(fechaAprobacionMs) || fecha >= fechaAprobacionMs),
    )
    .sort((a, b) => a - b);
  const primeraAccionPosteriorMs = fechasAccionesPosteriores[0] ?? null;
  const eventosPosteriores = administrador.historial
    .filter((evento) => {
      if (evento.tipo === "aprobada") return false;
      if (
        evento.tipo !== "asignada" ||
        !veredaInicialId ||
        evento.veredaId !== veredaInicialId ||
        !Number.isFinite(fechaAprobacionMs)
      ) {
        return true;
      }

      const fechaAsignacionMs = Date.parse(evento.fecha);
      const esAsignacionInicial =
        Number.isFinite(fechaAsignacionMs) &&
        fechaAsignacionMs >= fechaAprobacionMs &&
        (primeraAccionPosteriorMs === null || fechaAsignacionMs <= primeraAccionPosteriorMs);
      return !esAsignacionInicial;
    })
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));

  const hitosIniciales: HitoTimelineAdministrativo[] = [
    {
      id: `solicitud-enviada-${administrador.id}`,
      tipo: "enviada",
      fecha: administrador.fechaSolicitud,
      veredaId: null,
    },
    {
      id: `solicitud-revision-${administrador.id}`,
      tipo: "revision",
      fecha: null,
      veredaId: null,
    },
    {
      id: aprobacion?.id ?? `solicitud-aprobada-${administrador.id}`,
      tipo: "aprobada",
      fecha: fechaAprobacion,
      veredaId: veredaInicialId,
      motivo: aprobacion?.motivo ?? null,
    },
  ];

  return [...hitosIniciales, ...eventosPosteriores];
}

export function obtenerAsignacionesVigentes(
  asignaciones: AsignacionAdministrativaVista[],
): AsignacionAdministrativaVista[] {
  return asignaciones.filter((item) => item.estado === "activa" && item.vigenteHasta === null);
}

export function obtenerAsignacionesDeAdministrador(
  data: DatosAdministradores,
  perfilId: string,
): AsignacionAdministrativaVista[] {
  return obtenerAsignacionesVigentes(data.asignaciones).filter(
    (item) => item.perfilId === perfilId,
  );
}

export function obtenerVeredasDisponibles(data: DatosAdministradores, perfilId: string) {
  const asignacionesPerfil = obtenerAsignacionesDeAdministrador(data, perfilId);
  if (asignacionesPerfil.length > 1) return [];
  const veredaActualId = asignacionesPerfil[0]?.veredaId ?? null;
  const asignacionesVigentes = obtenerAsignacionesVigentes(data.asignaciones);
  return data.veredas.filter(
    (vereda) =>
      vereda.activa &&
      vereda.id !== veredaActualId &&
      !asignacionesVigentes.some(
        (asignacion) => asignacion.veredaId === vereda.id && asignacion.perfilId !== perfilId,
      ),
  );
}

export function administradorSinAsignacion(
  data: DatosAdministradores,
  administrador: AdministradorVista,
): boolean {
  if (administrador.estado === "retirado") return false;
  return obtenerAsignacionesDeAdministrador(data, administrador.id).length === 0;
}

function conteosAsignacionPorPerfil(data: DatosAdministradores): Map<string, number> {
  const conteos = new Map<string, number>();
  for (const asignacion of obtenerAsignacionesVigentes(data.asignaciones)) {
    conteos.set(asignacion.perfilId, (conteos.get(asignacion.perfilId) ?? 0) + 1);
  }
  return conteos;
}

export function construirCoberturaVeredas(data: DatosAdministradores): CoberturaVeredaVista[] {
  const asignacionesVigentes = obtenerAsignacionesVigentes(data.asignaciones);
  const administradoresPorId = new Map(data.administradores.map((item) => [item.id, item]));
  const asignacionesPorPerfil = conteosAsignacionPorPerfil(data);
  const solicitudesPorVereda = new Map<string, number>();

  for (const solicitud of data.solicitudesPendientes) {
    if (!solicitud.veredaId) continue;
    solicitudesPorVereda.set(
      solicitud.veredaId,
      (solicitudesPorVereda.get(solicitud.veredaId) ?? 0) + 1,
    );
  }

  return data.veredas
    .filter((vereda) => vereda.activa)
    .map((vereda) => {
      const asignaciones = asignacionesVigentes.filter((item) => item.veredaId === vereda.id);
      const relaciones = asignaciones.map((asignacion) => ({
        asignacion,
        administrador: administradoresPorId.get(asignacion.perfilId) ?? null,
      }));
      const activos = relaciones.filter(({ administrador }) => administrador?.estado === "activo");
      const suspendidos = relaciones.filter(
        ({ administrador }) => administrador?.estado === "suspendido",
      );
      const perfilConMultiplesAsignaciones = relaciones.some(
        ({ administrador }) =>
          administrador !== null && (asignacionesPorPerfil.get(administrador.id) ?? 0) > 1,
      );
      const perfilesDesconocidos = relaciones.some(({ administrador }) => administrador === null);
      const perfilesRetirados = relaciones.some(
        ({ administrador }) => administrador?.estado === "retirado",
      );
      const duplicidad = relaciones.length > 1;
      let estado: CoberturaVeredaVista["estado"];
      let detalleInconsistencia: string | null = null;

      if (
        perfilesDesconocidos ||
        perfilesRetirados ||
        duplicidad ||
        perfilConMultiplesAsignaciones
      ) {
        estado = "inconsistente";
        if (perfilesDesconocidos) {
          detalleInconsistencia = "Hay una asignación vigente sin perfil administrativo asociado.";
        } else if (perfilesRetirados) {
          detalleInconsistencia = "Un perfil retirado conserva una asignación vigente.";
        } else if (perfilConMultiplesAsignaciones) {
          detalleInconsistencia =
            "Un administrador aparece con más de una asignación territorial vigente.";
        } else {
          detalleInconsistencia =
            "Hay más de una asignación territorial vigente asociada a esta vereda.";
        }
      } else if (activos.length === 1) {
        estado = "cubierta";
      } else if (suspendidos.length === 1) {
        estado = "suspendida";
      } else {
        estado = "vacante";
      }

      return {
        vereda,
        estado,
        administradorActivo: estado === "cubierta" ? (activos[0]?.administrador ?? null) : null,
        administradoresRelacionados: relaciones.flatMap(({ administrador }) =>
          administrador ? [administrador] : [],
        ),
        administradoresSuspendidos: suspendidos.flatMap(({ administrador }) =>
          administrador ? [administrador] : [],
        ),
        solicitudesPendientes: solicitudesPorVereda.get(vereda.id) ?? 0,
        detalleInconsistencia,
      };
    });
}

export function obtenerRelacionesTerritorialesAnomalas(
  data: DatosAdministradores,
): RelacionTerritorialAnomala[] {
  const veredasPorId = new Map(data.veredas.map((vereda) => [vereda.id, vereda]));
  const administradoresPorId = new Map(data.administradores.map((item) => [item.id, item]));

  return obtenerAsignacionesVigentes(data.asignaciones).flatMap<RelacionTerritorialAnomala>(
    (asignacion) => {
      const vereda = veredasPorId.get(asignacion.veredaId);
      if (vereda?.activa) return [];

      return [
        {
          asignacionId: asignacion.id,
          perfilId: asignacion.perfilId,
          administradorNombre: administradoresPorId.get(asignacion.perfilId)?.nombre ?? null,
          veredaId: asignacion.veredaId,
          veredaNombre: vereda?.nombre ?? null,
          tipo: vereda ? "vereda-inactiva" : "vereda-desconocida",
        },
      ];
    },
  );
}

export function calcularIndicadoresAdministradores(data: DatosAdministradores) {
  const cobertura = construirCoberturaVeredas(data);
  const veredasElegibles = data.veredas.filter((vereda) => vereda.activa).length;
  const cubiertas = cobertura.filter((vereda) => vereda.estado === "cubierta").length;
  const activas = data.administradores.filter((item) => item.estado === "activo").length;
  const suspendidas = data.administradores.filter((item) => item.estado === "suspendido").length;
  const retiradas = data.administradores.filter((item) => item.estado === "retirado").length;
  const sinAsignacion = data.administradores.filter((item) =>
    administradorSinAsignacion(data, item),
  ).length;

  return {
    activas,
    suspendidas,
    retiradas,
    sinAsignacion,
    totalVeredas: veredasElegibles,
    veredasCubiertas: cubiertas,
    veredasSinCoberturaActiva: veredasElegibles - cubiertas,
    porcentajeCobertura: veredasElegibles === 0 ? 0 : (cubiertas / veredasElegibles) * 100,
  };
}

function fechaAsignacion(data: DatosAdministradores, administrador: AdministradorVista): string {
  const asignacion = obtenerAsignacionesDeAdministrador(data, administrador.id).sort((a, b) =>
    b.vigenteDesde.localeCompare(a.vigenteDesde),
  )[0];
  return asignacion?.vigenteDesde ?? "";
}

export function filtrarAdministradores(
  data: DatosAdministradores,
  filtros: FiltrosAdministradores,
): AdministradorVista[] {
  const query = normalizarTextoAdministrador(filtros.busqueda);
  const veredasPorId = new Map(data.veredas.map((vereda) => [vereda.id, vereda.nombre]));
  const resultado = data.administradores.filter((administrador) => {
    if (filtros.estado !== "todos" && administrador.estado !== filtros.estado) return false;
    const asignaciones = obtenerAsignacionesDeAdministrador(data, administrador.id);
    if (filtros.veredaId && !asignaciones.some((item) => item.veredaId === filtros.veredaId)) {
      return false;
    }
    const tieneAsignacionVigente = asignaciones.length > 0;
    if (filtros.asignacion === "sin-asignacion" && tieneAsignacionVigente) return false;
    if (filtros.asignacion === "con-asignacion" && !tieneAsignacionVigente) return false;
    if (!query) return true;

    const nombresVereda = asignaciones.map((item) => veredasPorId.get(item.veredaId) ?? "");
    const texto = normalizarTextoAdministrador(
      [administrador.nombre, administrador.correo ?? "", ...nombresVereda].join(" "),
    );
    return texto.includes(query);
  });

  return resultado.sort((left, right) => {
    if (filtros.orden === "asignacion-reciente") {
      return fechaAsignacion(data, right).localeCompare(fechaAsignacion(data, left));
    }
    if (filtros.orden === "estado") {
      const ordenEstado: Record<EstadoCuentaAdministrativa, number> = {
        activo: 0,
        suspendido: 1,
        retirado: 2,
      };
      return (
        ordenEstado[left.estado] - ordenEstado[right.estado] ||
        left.nombre.localeCompare(right.nombre, "es")
      );
    }
    return left.nombre.localeCompare(right.nombre, "es", { sensitivity: "base" });
  });
}

export function filtrarCobertura(
  cobertura: CoberturaVeredaVista[],
  options: { busqueda: string; estado: FiltroCobertura; orden: OrdenCobertura },
): CoberturaVeredaVista[] {
  const query = normalizarTextoAdministrador(options.busqueda);
  return cobertura
    .filter((item) => options.estado === "todas" || item.estado === options.estado)
    .filter((item) => !query || normalizarTextoAdministrador(item.vereda.nombre).includes(query))
    .sort((left, right) => {
      if (options.orden === "situacion") {
        return (
          left.estado.localeCompare(right.estado) ||
          left.vereda.nombre.localeCompare(right.vereda.nombre, "es")
        );
      }
      return left.vereda.nombre.localeCompare(right.vereda.nombre, "es", { sensitivity: "base" });
    });
}

export function paginarLista<T>(
  elementos: T[],
  paginaSolicitada: number,
  tamanoPagina: number,
): ResultadoPaginacion<T> {
  const paginas = Math.max(1, Math.ceil(elementos.length / tamanoPagina));
  const pagina = Math.min(Math.max(0, paginaSolicitada), paginas - 1);
  const desde = elementos.length === 0 ? 0 : pagina * tamanoPagina;
  const hasta = Math.min(desde + tamanoPagina, elementos.length);
  return {
    elementos: elementos.slice(desde, hasta),
    pagina,
    paginas,
    total: elementos.length,
    desde: elementos.length === 0 ? 0 : desde + 1,
    hasta,
  };
}

export function analizarReactivacion(
  data: DatosAdministradores,
  administrador: AdministradorVista,
): { permitida: boolean; motivo: string | null; veredaEnConflicto: string | null } {
  if (administrador.estado === "retirado") {
    return {
      permitida: false,
      motivo:
        "La cuenta fue retirada. Una eventual reincorporación requiere una nueva decisión administrativa.",
      veredaEnConflicto: null,
    };
  }
  if (administrador.estado !== "suspendido") {
    return { permitida: false, motivo: "La cuenta no está suspendida.", veredaEnConflicto: null };
  }

  const asignaciones = obtenerAsignacionesDeAdministrador(data, administrador.id);
  if (asignaciones.length > 1) {
    return {
      permitida: false,
      motivo:
        "La cuenta tiene más de una asignación vigente y requiere revisión antes de reactivarse.",
      veredaEnConflicto: null,
    };
  }
  const asignacion = asignaciones[0];
  if (!asignacion) return { permitida: true, motivo: null, veredaEnConflicto: null };

  const ocupantes = obtenerAsignacionesVigentes(data.asignaciones).filter(
    (item) => item.veredaId === asignacion.veredaId && item.perfilId !== administrador.id,
  );
  if (ocupantes.length > 0) {
    const hayOtroActivo = ocupantes.some(
      (item) =>
        data.administradores.find((perfil) => perfil.id === item.perfilId)?.estado === "activo",
    );
    const vereda =
      data.veredas.find((item) => item.id === asignacion.veredaId)?.nombre ?? "la vereda asignada";
    return {
      permitida: false,
      motivo: hayOtroActivo
        ? `${vereda} ya tiene otro administrador activo. Reasigna esta cuenta a una vereda disponible antes de reactivarla.`
        : `${vereda} conserva otra asignación territorial vigente. Requiere una decisión explícita antes de reactivar esta cuenta.`,
      veredaEnConflicto: asignacion.veredaId,
    };
  }

  return { permitida: true, motivo: null, veredaEnConflicto: null };
}

function exigirMotivo(motivo: string): string {
  const limpio = motivo.trim();
  if (!limpio) throw new Error("Es obligatorio indicar el motivo de la decisión administrativa.");
  return limpio;
}

function exigirAdministrador(data: DatosAdministradores, perfilId: string): AdministradorVista {
  const administrador = data.administradores.find((item) => item.id === perfilId);
  if (!administrador) throw new Error("No se encontró el perfil administrativo DEMO.");
  return administrador;
}

function construirEvento(
  tipo: TipoEventoAdministrativo,
  perfilId: string,
  fecha: string,
  veredaId: string | null,
  motivo: string,
  veredaAnteriorId: string | null = null,
  veredaNuevaId: string | null = null,
) {
  return {
    id: `demo-evento-${perfilId}-${tipo}-${fecha}`,
    tipo,
    fecha,
    veredaId,
    ...(veredaAnteriorId ? { veredaAnteriorId } : {}),
    ...(veredaNuevaId ? { veredaNuevaId } : {}),
    motivo,
  } as const;
}

function asegurarUnaAsignacionPorAdministrador(data: DatosAdministradores, perfilId: string) {
  if (obtenerAsignacionesDeAdministrador(data, perfilId).length > 1) {
    throw new Error(
      "La cuenta DEMO tiene varias asignaciones vigentes y requiere revisión manual.",
    );
  }
}

function exigirVeredaDisponible(data: DatosAdministradores, perfilId: string, veredaId: string) {
  const vereda = data.veredas.find((item) => item.id === veredaId && item.activa);
  if (!vereda) throw new Error("Selecciona una vereda activa incluida en el catálogo DEMO.");
  const otraAsignacion = obtenerAsignacionesVigentes(data.asignaciones).find(
    (item) => item.veredaId === veredaId && item.perfilId !== perfilId,
  );
  if (otraAsignacion) {
    const otraCuenta = data.administradores.find((item) => item.id === otraAsignacion.perfilId);
    throw new Error(
      otraCuenta?.estado === "activo"
        ? "La vereda ya tiene otro administrador activo; no se creó una asignación duplicada."
        : "La vereda conserva una asignación vigente, aunque la cuenta esté suspendida. Requiere revisión explícita.",
    );
  }
}

export function simularAccionAdministrativa(
  datos: DatosAdministradores,
  accion: AccionAdministrativa,
): DatosAdministradores {
  const motivo = exigirMotivo(accion.motivo);
  const administrador = exigirAdministrador(datos, accion.perfilId);
  asegurarUnaAsignacionPorAdministrador(datos, administrador.id);
  const nueva: DatosAdministradores = structuredClone(datos);
  const admin = nueva.administradores.find((item) => item.id === administrador.id)!;
  const asignacionesActuales = obtenerAsignacionesDeAdministrador(nueva, admin.id);
  const asignacionActual = asignacionesActuales[0] ?? null;

  switch (accion.tipo) {
    case "suspender": {
      if (admin.estado !== "activo") throw new Error("Solo se puede suspender una cuenta activa.");
      admin.estado = "suspendido";
      admin.historial.push(
        construirEvento(
          "suspendida",
          admin.id,
          accion.fecha,
          asignacionActual?.veredaId ?? null,
          motivo,
        ),
      );
      break;
    }
    case "retirar": {
      if (admin.estado === "retirado") throw new Error("La cuenta ya fue retirada.");
      admin.estado = "retirado";
      for (const asignacion of nueva.asignaciones) {
        if (
          asignacion.perfilId === admin.id &&
          asignacion.estado === "activa" &&
          asignacion.vigenteHasta === null
        ) {
          asignacion.estado = "revocada";
          asignacion.vigenteHasta = accion.fecha;
          asignacion.motivo = motivo;
        }
      }
      admin.historial.push(
        construirEvento(
          "retirada",
          admin.id,
          accion.fecha,
          asignacionActual?.veredaId ?? null,
          motivo,
        ),
      );
      break;
    }
    case "reactivar": {
      const verificacion = analizarReactivacion(nueva, admin);
      if (!verificacion.permitida)
        throw new Error(verificacion.motivo ?? "No se puede reactivar esta cuenta.");
      admin.estado = "activo";
      admin.historial.push(
        construirEvento(
          "reactivada",
          admin.id,
          accion.fecha,
          asignacionActual?.veredaId ?? null,
          motivo,
        ),
      );
      break;
    }
    case "asignar": {
      if (asignacionActual?.veredaId === accion.veredaId) {
        throw new Error("La vereda seleccionada ya es la asignación vigente de esta cuenta.");
      }
      exigirVeredaDisponible(nueva, admin.id, accion.veredaId);
      const esReasignacion = Boolean(asignacionActual);
      if (asignacionActual) {
        const anterior = nueva.asignaciones.find((item) => item.id === asignacionActual.id)!;
        anterior.estado = "revocada";
        anterior.vigenteHasta = accion.fecha;
        anterior.motivo = motivo;
      }
      nueva.asignaciones.push({
        id: `demo-asignacion-${admin.id}-${accion.fecha}`,
        perfilId: admin.id,
        veredaId: accion.veredaId,
        estado: "activa",
        vigenteDesde: accion.fecha,
        vigenteHasta: null,
        motivo,
      });
      admin.historial.push(
        construirEvento(
          esReasignacion ? "reasignada" : "asignada",
          admin.id,
          accion.fecha,
          accion.veredaId,
          motivo,
          asignacionActual?.veredaId ?? null,
          accion.veredaId,
        ),
      );
      break;
    }
  }

  return nueva;
}

export function estadoCoberturaLabel(estado: CoberturaVeredaVista["estado"]): string {
  const etiquetas: Record<CoberturaVeredaVista["estado"], string> = {
    cubierta: "Cubierta",
    suspendida: "Asignación suspendida",
    vacante: "Vacante",
    inconsistente: "Requiere revisión",
  };
  return etiquetas[estado];
}

export function filtrarCoberturaPorEstado(
  cobertura: CoberturaVeredaVista[],
  filtro: FiltroCobertura,
  orden: OrdenCobertura,
): CoberturaVeredaVista[] {
  return filtrarCobertura(cobertura, { busqueda: "", estado: filtro, orden });
}
