# Seguridad en AlertaVereda

AlertaVereda es una plataforma comunitaria de prevención y alertas para las veredas rurales de Ebéjico (Antioquia). Este documento describe cómo se gestiona la seguridad del código y de la cadena de suministro, y cómo reportar un problema.

## Cómo reportar una vulnerabilidad

No abras un issue público con detalles de una vulnerabilidad. Envía un correo al mantenedor del repositorio (Emiliano Henao Ortiz) indicando:

- versión o commit afectado,
- pasos para reproducirlo,
- impacto que consideras que tiene,
- cualquier prueba de concepto, sin datos reales de terceros.

Recibirás una confirmación de recepción y, cuando exista una corrección o una decisión de aplazamiento justificada, una respuesta con el motivo.

## Alcance

Este repositorio contiene el frontend y las funciones de servidor (TanStack Start) de la plataforma. La base de datos, la autenticación y las políticas de acceso viven en Supabase; los cambios que las afectan se revisan y aprueban por separado antes de aplicarse.

## Controles activos

| Control | Dónde | Estado |
| --- | --- | --- |
| Integración continua (`calidad`, `e2e`) | `.github/workflows/ci.yml` | Obligatoria en el ruleset `proteger-main` |
| Análisis estático con CodeQL | Configuración predeterminada de GitHub | Activo (lenguajes actions, javascript, typescript, python) |
| Auditoría de dependencias (`bun audit` + línea base) | `.github/workflows/security.yml` | Activo, **no obligatorio** todavía |
| Alertas de Dependabot | Configuración del repositorio | Activo |
| Actualizaciones de versión de Dependabot | `.github/dependabot.yml` | Propuesto en la rama `chore/security-infrastructure` |
| Envío de inventario a la Dependency Submission API | — | Diseñado, **no activado** |

El ruleset `proteger-main` exige las comprobaciones `calidad` y `e2e`, y el entorno `Preview` de Vercel. Ningún cambio llega a `main` sin pasar por un Pull Request.

## Dependencias y cadena de suministro

- El proyecto usa Bun como único gestor de paquetes (`bun.lock` textual). No se mantienen `package-lock.json`, `yarn.lock` ni `pnpm-lock.yaml`.
- GitHub todavía no lee `bun.lock` para construir el grafo de dependencias: solo ve las versiones declaradas en `package.json`. Por eso el 5 de diciembre de 2026 el grafo mostraba 74 paquetes directos y ninguna dependencia transitiva.
- La auditoría del 5 de diciembre de 2026 encontró 37 avisos (30 identificadores GHSA distintos) que afectan a 12 paquetes, 10 de ellos transitivos. La línea base de `.github/security-baseline.json` declara cada uno con justificación, condición de revisión y fecha de vencimiento.
- Las actualizaciones de **seguridad** de Dependabot no están soportadas para Bun. Por eso la detección depende de `bun audit` y la remediación es manual.

## Secretos

No se versionan credenciales. Los flujos de CI usan valores ficticios para las variables de Supabase y el `GITHUB_TOKEN` con permisos mínimos. Cualquier secreto detectado en un commit debe rotarse de inmediato y notificarse al mantenedor.

## Documentación relacionada

- [Job de seguridad](docs/seguridad/01-job-seguridad.md)
- [Dependabot y Bun](docs/seguridad/02-dependabot-bun.md)
- [Dependency Submission API](docs/seguridad/03-dependency-submission.md)
- [Línea base y registro de hallazgos](docs/seguridad/04-linea-base-hallazgos.md)
- [Validación y reversión](docs/seguridad/05-validacion-y-reversion.md)
