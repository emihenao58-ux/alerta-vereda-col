# Vereda Connect

Quiero generar el esqueleto inicial de AlertaVereda, una plataforma web

comunitaria de prevención y alertas para las veredas rurales de Ebéjico,

Antioquia (Colombia). Incluye estos módulos: Emergencias, Vías, Servicios,

Avisos y Reportar, con dos tipos de usuario (habitante y

administrador/Junta de Acción Comunal), diseño mobile-first, y estos colores

exactos: verde bosque #2F5D45, papel kraft #EDE6D3, dorado #C99A2E,

terracota #A8472E, y los colores de severidad rojo #C23B2E / naranja #DB7B33

/ verde #3C8A5B. Incluye un botón fijo de "Llamar a emergencias · 123"

siempre visible en pantalla.

Genera la base de frontend + backend + autenticación de los dos roles, y la

estructura de datos para los 5 módulos. No necesito que quede lista para

producción todavía — esto se va a revisar y refinar después por Cursor y por

Claude.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/167cd06b-66fa-432b-9847-c9383b37082a).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? This repository tracks `bun.lock`; the reproducible installation below was verified with Bun 1.4.5.

```sh
git clone <this-repository-url>
cd <repository-name>
bun install --frozen-lockfile
bun run dev
```

## Documentación técnica

- [Módulo 2 — Auditoría técnica de reportes, Reportar y dependencias](docs/modulo-2-auditoria-reportar-dependencias.md)
- [Pendientes de backend](docs/pendientes-backend.md)
