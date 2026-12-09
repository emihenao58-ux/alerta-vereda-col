import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AuthSplash } from "@/components/admin/auth-splash";
import { AppStartupSplash } from "@/components/app-startup-splash";
import { LogoutTransition } from "@/components/logout-transition";
import { NavegacionSesionProvider } from "@/components/navegacion-sesion";
import { ThemeTransitionLayers } from "@/components/theme-transition-layers";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/hooks/use-auth";
import { PreferenciasM4Provider } from "@/hooks/use-m4-preferences";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import { reportLovableError } from "../lib/lovable-error-reporting";
import {
  STARTUP_PHRASE_APPLY_SCRIPT,
  STARTUP_PHRASE_BOOTSTRAP_SCRIPT,
} from "@/lib/startup-phrases";

const GOOGLE_OAUTH_STARTUP_SPLASH_GUARD_SCRIPT = `try {
  const isGoogleOAuthCallback =
    window.location.pathname === "/auth" &&
    new URLSearchParams(window.location.hash.slice(1)).has("provider_token");
  if (isGoogleOAuthCallback) {
    document.documentElement.setAttribute("data-google-oauth-pending", "true");
  }
} catch {
  // Preserve normal startup behavior if the callback URL cannot be parsed.
}`;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ reset }: { error: unknown; reset: () => void }) {
  console.error("Error en el boundary de la ruta raíz.");
  const router = useRouter();

  useEffect(() => {
    reportLovableError(new Error("Error en el boundary de la ruta raíz."), {
      boundary: "tanstack_root_error_component",
    });
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "AlertaVereda · Ebéjico, Antioquia" },
      {
        name: "description",
        content:
          "Plataforma comunitaria de prevención y alertas para las veredas rurales de Ebéjico.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Zilla+Slab:wght@500;600;700&family=Work+Sans:wght@400;500;600&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/alertavereda-192.png", sizes: "192x192" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: STARTUP_PHRASE_BOOTSTRAP_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: GOOGLE_OAUTH_STARTUP_SPLASH_GUARD_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        <ThemeTransitionLayers />
        {children}
        <script dangerouslySetInnerHTML={{ __html: STARTUP_PHRASE_APPLY_SCRIPT }} />
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PreferenciasM4Provider>
          <NavegacionSesionProvider>
            <AppStartupSplash />
            {/* The splash stays mounted across route changes so login never reveals a blank frame. */}
            <AuthSplash />
            <LogoutTransition />
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
            <Toaster position="top-center" />
          </NavegacionSesionProvider>
        </PreferenciasM4Provider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
