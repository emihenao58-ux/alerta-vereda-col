# Infraestructura de calidad del backend — Línea 03

Esta carpeta documenta el laboratorio de pruebas aislado que prepara el futuro
backend de AlertaVereda **sin desarrollarlo**. El laboratorio no contiene el
esquema real del proyecto ni datos de personas: solo un esquema ficticio mínimo
(`public.lab_notas`) que sirve para comprobar que las herramientas de calidad
funcionan.

> Alcance vigente: Etapa 2.5 (verificación de seguridad y consolidación). El
> laboratorio **no** está conectado a ningún proyecto de Supabase remoto, no usa
> el `.env` versionado y no modifica `supabase/`, `src/`, `package.json`,
> `bun.lock` ni los workflows de CI. Cualquier uso del backend real queda para
> fases posteriores y requiere autorización expresa.

## Documentos

| Documento | Contenido |
| --- | --- |
| [01-arquitectura.md](01-arquitectura.md) | Componentes, puertos, red propia, Studio bajo demanda, archivos, decisiones y límites reales de aislamiento. |
| [02-instalacion.md](02-instalacion.md) | Instalación reproducible de Docker y de la CLI en Linux y en Windows 11 con WSL 2, con versiones fijadas y verificación de integridad. |
| [03-operacion.md](03-operacion.md) | Comandos del día a día, guardia de entorno, modos con y sin Studio, pruebas, lint, reconstrucción, verificación de la parada y limpieza selectiva. |
| [04-portabilidad.md](04-portabilidad.md) | Matriz de lo comprobado y lo pendiente por sistema y arquitectura, qué es específico de este sandbox y riesgos residuales. |
| [workflow-borrador.yml](workflow-borrador.yml) | Borrador **no activo** del workflow de GitHub Actions para la Fase 4, en modo sin interfaz. |

## Resumen operativo

```bash
# Desde la raíz del repositorio, con Docker activo y la CLI de Supabase en PATH:
node scripts/backend-qa/laboratorio.mjs verificar   # guardia, motor y plan de red
node scripts/backend-qa/laboratorio.mjs arrancar     # levanta el laboratorio (sin Studio)
node scripts/backend-qa/laboratorio.mjs pruebas      # pgTAP sobre el esquema ficticio
node scripts/backend-qa/laboratorio.mjs pruebas      # pgTAP: 6 suites, 97 comprobaciones
node scripts/backend-qa/laboratorio.mjs api          # integración HTTP (13 comprobaciones)
node scripts/backend-qa/laboratorio.mjs lint         # lint consultivo (no bloqueante)
node scripts/backend-qa/laboratorio.mjs reiniciar    # reconstruye desde las migraciones
node scripts/backend-qa/laboratorio.mjs detener      # apaga y verifica que no quede nada

# Con el laboratorio en marcha:
node scripts/backend-qa/controles-negativos.mjs      # que las herramientas detectan fallos
node scripts/backend-qa/ciclo-completo.mjs           # ciclo de vida completo, con tiempos
```

Para inspeccionar el esquema con la interfaz gráfica: `estudio encender` y, al
terminar, `estudio apagar`.

Todos los comandos pasan primero por una guardia que comprueba que la
configuración es la del laboratorio y aborta si detecta un destino remoto, una
variable sensible en el entorno o un estado de vinculación. Las pruebas de los
scripts son `node --test scripts/backend-qa/*.test.mjs` (67 en total).

Los servicios se publican solo en `127.0.0.1` gracias a la red propia
`alertavereda-lab-qa-net`; `publicacion` lo verifica en cada arranque.
> Alcance vigente: Fase 3 (validación funcional y pruebas piloto). El
