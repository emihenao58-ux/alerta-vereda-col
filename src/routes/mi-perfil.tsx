import { createFileRoute, redirect } from "@tanstack/react-router";
import { validarBusquedaCuentaSuperadmin } from "@/lib/superadmin-account-return";

export const Route = createFileRoute("/mi-perfil")({
  validateSearch: validarBusquedaCuentaSuperadmin,
  beforeLoad: ({ search }) => {
    const returnTo = validarBusquedaCuentaSuperadmin({ returnTo: search.returnTo }).returnTo;
    throw redirect({
      to: "/configuracion",
      ...(returnTo ? { search: { returnTo } } : {}),
      replace: true,
    });
  },
});
