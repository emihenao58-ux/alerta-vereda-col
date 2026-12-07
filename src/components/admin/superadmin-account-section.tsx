import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { AdminShell } from "@/components/admin/admin-shell";
import { useAuth } from "@/hooks/use-auth";

export function CuentaSeccionShell({ children }: { children: ReactNode }) {
  const { esSuperadmin } = useAuth();

  return esSuperadmin ? (
    <AdminShell area="gestion" compactHeader>
      {children}
    </AdminShell>
  ) : (
    <AppShell>{children}</AppShell>
  );
}
