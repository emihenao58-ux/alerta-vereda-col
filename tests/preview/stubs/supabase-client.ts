import type { SupabaseClient } from "@supabase/supabase-js";

type PreviewWindow = Window & {
  __AV_PREVIEW_ISOLATION__?: {
    externalAttempts: string[];
    cspViolations: string[];
    supabaseCalls: number;
  };
};

function rejectSupabaseOperation(operation: PropertyKey): never {
  if (typeof window !== "undefined") {
    const state = (window as PreviewWindow).__AV_PREVIEW_ISOLATION__;
    if (state) {
      state.supabaseCalls += 1;
      window.dispatchEvent(new Event("av-preview-isolation-update"));
      document.documentElement.dataset["previewIsolation"] = "blocked-attempt";
    }
  }
  throw new Error(
    `El laboratorio de detalle está aislado; se rechazó el acceso Supabase (${String(operation)}).`,
  );
}

/** Todas las operaciones reales fallan cerradas; no existe fallback a credenciales. */
export const supabase = new Proxy(Object.create(null) as Record<PropertyKey, unknown>, {
  get(_target, property) {
    if (property === "then") return undefined;
    return (..._args: unknown[]) => rejectSupabaseOperation(property);
  },
}) as unknown as SupabaseClient;
