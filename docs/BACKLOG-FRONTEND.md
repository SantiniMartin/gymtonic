# Backlog del frontend (Next.js + Figma)

Tareas del frontend de Gym Tonic (`apps/web` en **Next.js App Router**) organizadas por fase y alineadas 1:1 con los **66 frames de Figma** y la API de `apps/api`. Cada tarea es un issue de GitHub con sus pantallas de Figma, rutas, endpoints, checklist y criterios de aceptación; cada fase es un milestone.

- Rama base de trabajo: `develop`
- Plan técnico del frontend: [../PLAN-FRONTEND.md](../PLAN-FRONTEND.md)
- Backlog del backend: [BACKLOG-BACKEND.md](BACKLOG-BACKEND.md)
- Issues en GitHub: https://github.com/SantiniMartin/gymtonic/issues?q=label%3Afrontend

## Flujo de trabajo en equipo

1. Crear una rama desde `develop` con el número del issue: `feature/<n>-descripcion-corta` (por ejemplo `feature/73-nextjs-base-ui-kit`).
2. Abrir el PR hacia `develop` incluyendo `Closes #<n>` en la descripción.
3. Una vez mergeada la **Fase 12 (Base `#73`–`#75`)**, todo el equipo puede trabajar en paralelo sobre las Fases 13, 14, 15 y 16 sin conflictos de archivos.

---

## Fase 12 · Base Next.js, UI Kit y Auth (Frontend)

Migración a Next.js (`:5173`), sistema de diseño Figma (Oscuro/Claro), cliente API con auto-refresh, `AppShell`, Login/Recuperación y Mi Cuenta + Avisos.

| Issue                                                      | Tarea                                                                                   | Pantallas Figma                         | Labels                          | Estado       |
| :--------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :-------------------------------------- | :------------------------------ | :----------- |
| [#73](https://github.com/SantiniMartin/gymtonic/issues/73) | Migración de `apps/web` a Next.js (App Router) y sistema de diseño Figma (Oscuro/Claro) | `Componentes UI`, `Loading · Mancuerna` | `frontend` `infra`              | ✅ Hecho     |
| [#74](https://github.com/SantiniMartin/gymtonic/issues/74) | Cliente API con auto-refresh, `AuthContext`, `AppShell` por rol y Login / Recuperación  | `01`, `02`, `03`                        | `frontend` `auth`               | ⬜ Pendiente |
| [#75](https://github.com/SantiniMartin/gymtonic/issues/75) | Modal de Mi cuenta y seguridad + bandeja de avisos (notificaciones in-app)              | `23`                                    | `frontend` `auth` `integración` | ⬜ Pendiente |

## Fase 13 · Onboarding y Portal del Socio (Frontend)

Alta inicial en 2 pasos, Pase QR rotativo, Catálogo ExerciseDB, Mis Rutinas + Historial + PDF, Progreso físico, Horarios y Cuotas/Checkout.

| Issue                                                      | Tarea                                                                          | Pantallas Figma          | Labels                                         | Estado       |
| :--------------------------------------------------------- | :----------------------------------------------------------------------------- | :----------------------- | :--------------------------------------------- | :----------- |
| [#76](https://github.com/SantiniMartin/gymtonic/issues/76) | Onboarding del socio nuevo en 2 pasos (horarios + elección de entrenador)      | `04`, `29`               | `frontend` `alumno`                            | ⬜ Pendiente |
| [#77](https://github.com/SantiniMartin/gymtonic/issues/77) | Inicio del socio y Pase QR rotativo en vivo (Desktop + Mobile)                 | `05`, `M01`              | `frontend` `alumno` `auth`                     | ⬜ Pendiente |
| [#78](https://github.com/SantiniMartin/gymtonic/issues/78) | Catálogo de ejercicios ExerciseDB con filtros dinámicos y reproductor GIF      | `20`                     | `frontend` `alumno` `entrenador` `integración` | ⬜ Pendiente |
| [#79](https://github.com/SantiniMartin/gymtonic/issues/79) | Mis rutinas del socio, checks interactivos, PDF e historial (Desktop + Mobile) | `06`, `21`, `M02`, `M03` | `frontend` `alumno`                            | ⬜ Pendiente |
| [#80](https://github.com/SantiniMartin/gymtonic/issues/80) | Evolución y progreso físico del socio con gráfico Recharts                     | `07`                     | `frontend` `alumno`                            | ⬜ Pendiente |
| [#81](https://github.com/SantiniMartin/gymtonic/issues/81) | Mis horarios semanales y cambio de entrenador personal                         | `08`, `29`               | `frontend` `alumno` `entrenador`               | ⬜ Pendiente |
| [#82](https://github.com/SantiniMartin/gymtonic/issues/82) | Mis cuotas, estado de cuenta y checkout de pago simulado                       | `09`                     | `frontend` `alumno` `pagos` `integración`      | ⬜ Pendiente |

## Fase 14 · Panel del Entrenador (Frontend)

Gestión y ficha de alumnos (rutina + evolución), bandeja y constructor de rutinas con ExerciseDB, fichaje de turnos con cronómetro y liquidaciones salariales.

| Issue                                                      | Tarea                                                                    | Pantallas Figma | Labels                                | Estado       |
| :--------------------------------------------------------- | :----------------------------------------------------------------------- | :-------------- | :------------------------------------ | :----------- |
| [#83](https://github.com/SantiniMartin/gymtonic/issues/83) | Panel de alumnos asignados al entrenador con ficha de rutina y evolución | `10`            | `frontend` `entrenador`               | ⬜ Pendiente |
| [#84](https://github.com/SantiniMartin/gymtonic/issues/84) | Gestión y constructor de rutinas del entrenador con catálogo ExerciseDB  | `22`, `11`      | `frontend` `entrenador` `integración` | ⬜ Pendiente |
| [#85](https://github.com/SantiniMartin/gymtonic/issues/85) | Fichaje de turnos en vivo y liquidaciones salariales del entrenador      | `12`, `13`      | `frontend` `entrenador` `pagos`       | ⬜ Pendiente |

## Fase 15 · Administración y Recepción QR (Frontend)

Dashboard y exportación Excel, ABM de usuarios/entrenadores, mesa de entrada/tarifas/reintegros, nómina/corrección de turnos, kiosco QR cámara y auditoría legible.

| Issue                                                      | Tarea                                                                            | Pantallas Figma  | Labels                                  | Estado       |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------- | :--------------- | :-------------------------------------- | :----------- |
| [#86](https://github.com/SantiniMartin/gymtonic/issues/86) | Dashboard administrativo de rendimiento, gráficos y exportación Excel (`.xlsx`)  | `14`             | `frontend` `admin`                      | ⬜ Pendiente |
| [#87](https://github.com/SantiniMartin/gymtonic/issues/87) | Gestión de usuarios, edición de perfil de entrenador, reasignación y rotación QR | `15`, `26`       | `frontend` `admin` `auth`               | ⬜ Pendiente |
| [#88](https://github.com/SantiniMartin/gymtonic/issues/88) | Mesa de entrada: pagos manuales, cuenta corriente, tarifas y reintegros          | `16`, `27`       | `frontend` `admin` `pagos`              | ⬜ Pendiente |
| [#89](https://github.com/SantiniMartin/gymtonic/issues/89) | Nómina de entrenadores y drawer de revisión/corrección de turnos                 | `17`, `28`       | `frontend` `admin` `entrenador` `pagos` | ⬜ Pendiente |
| [#90](https://github.com/SantiniMartin/gymtonic/issues/90) | Kiosco de control de acceso QR con cámara en vivo y 3 estados de morosidad       | `18`, `24`, `25` | `frontend` `admin` `pagos`              | ⬜ Pendiente |
| [#91](https://github.com/SantiniMartin/gymtonic/issues/91) | Auditoría administrativa humanizada con filtros y comparativa Antes/Ahora        | `19`             | `frontend` `admin`                      | ⬜ Pendiente |

## Fase 16 · PWA, Offline, E2E y Deploy (Frontend)

PWA instalable con cola offline de checks en sala, suscripción Web Push VAPID, tests E2E Playwright por rol y despliegue productivo.

| Issue                                                      | Tarea                                                                            | Pantallas Figma         | Labels                            | Estado       |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------- | :---------------------- | :-------------------------------- | :----------- |
| [#92](https://github.com/SantiniMartin/gymtonic/issues/92) | PWA instalable, cola offline de checks en sala y suscripción Web Push            | `M01`–`M03`, `23`       | `frontend` `alumno` `integración` | ⬜ Pendiente |
| [#93](https://github.com/SantiniMartin/gymtonic/issues/93) | Tests E2E con Playwright (flujos por rol), CI completo y configuración de deploy | Todas (flujos críticos) | `frontend` `testing` `infra`      | ⬜ Pendiente |
