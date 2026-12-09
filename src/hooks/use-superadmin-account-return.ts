import { useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { resolverRetornoSuperadmin } from "@/lib/superadmin-account-return";

export function useRetornoCuentaSuperadmin(returnTo: unknown) {
  const { esSuperadmin } = useAuth();
  const navigate = useNavigate();
  const destino = resolverRetornoSuperadmin(returnTo);
  const volver = useCallback(() => {
    void navigate({ href: destino.href });
  }, [destino.href, navigate]);

  return {
    esSuperadmin,
    onBack: esSuperadmin ? volver : undefined,
    backLabel: `Volver a ${destino.label}`,
  };
}
