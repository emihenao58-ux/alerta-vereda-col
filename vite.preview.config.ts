import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const repositoryRoot = fileURLToPath(new URL(".", import.meta.url));
const previewRoot = resolve(repositoryRoot, "tests/preview");
const previewOutput = "/tmp/alertavereda-report-detail-preview";
const previewHostSuffix = ".us5.manus.computer";

const isolationHeaders = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
} as const;

export default defineConfig({
  root: previewRoot,
  publicDir: resolve(repositoryRoot, "public"),
  envDir: resolve(previewRoot, "empty-env"),
  envPrefix: ["AV_PREVIEW_"],
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: "@/integrations/supabase/client",
        replacement: resolve(previewRoot, "stubs/supabase-client.ts"),
      },
      {
        find: "@/lib/admin-preview-bridge",
        replacement: resolve(previewRoot, "stubs/admin-preview-bridge.ts"),
      },
      {
        find: "@/hooks/use-auth",
        replacement: resolve(previewRoot, "stubs/use-auth.ts"),
      },
      { find: "@", replacement: resolve(repositoryRoot, "src") },
    ],
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: "0.0.0.0",
    port: 4178,
    strictPort: true,
    allowedHosts: [previewHostSuffix],
    cors: false,
    headers: isolationHeaders,
    fs: {
      allow: [
        previewRoot,
        resolve(repositoryRoot, "src"),
        resolve(repositoryRoot, "public"),
        resolve(repositoryRoot, "node_modules"),
      ],
      deny: [
        ".env",
        ".env.*",
        "**/.env",
        "**/.env.*",
        "**/.git/**",
        "*.{crt,pem,key}",
        "**/*.{crt,pem,key}",
      ],
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 4178,
    strictPort: true,
    allowedHosts: [previewHostSuffix],
    cors: false,
    headers: isolationHeaders,
  },
  build: {
    outDir: previewOutput,
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: { input: resolve(previewRoot, "index.html") },
  },
});
