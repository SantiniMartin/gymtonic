# Gym Tonic

App de gestión de gimnasio con tres roles (**alumno**, **entrenador** y **administrador**): rutinas personalizadas con ejercicios de [ExerciseDB](https://github.com/exercisedb/exercisedb-api) y descarga en PDF, seguimiento de progreso, cuotas y pagos (manuales y checkout simulado con webhook firmado), acceso por QR rotativo con control de morosidad, fichaje y nómina de entrenadores, dashboard con exportación a Excel y soporte PWA.

- **Plan completo:** [`docs/PLAN.md`](docs/PLAN.md)
- **Backlog del backend (issues por fase):** [`docs/BACKLOG-BACKEND.md`](docs/BACKLOG-BACKEND.md)
- **Arquitectura del backend (DTO + Repository):** [`docs/ARQUITECTURA-BACKEND.md`](docs/ARQUITECTURA-BACKEND.md)
- **API en producción (Azure):** `https://gymtonic-api.lemonhill-a3b19c40.brazilsouth.azurecontainerapps.io/api/health/ready`

Ramas: `develop` (rama por defecto / integración) y `main` (estable). Las tareas se trabajan en `feature/<issue>-descripcion` desde `develop`.

---

## Stack

- **API (`apps/api`):** Express 5 · TypeScript · Prisma 6 · PostgreSQL 16 · pino · argon2 · JWT · pdfkit · sharp · nodemailer · patrón DTO + Repository
- **Web (`apps/web`):** React 19 · Vite 7 · Tailwind CSS 4 · React Router 7 · TanStack Query
- **Testing y calidad:** Vitest + Supertest (70 archivos / 790 tests) · Playwright E2E · ESLint · Prettier
- **Infra local:** Docker Compose (PostgreSQL 16, Redis 7, Mailhog)
- **CI / CD y Cloud:** GitHub Actions (`ci.yml` con lint, Prettier, typecheck, Vitest, Prisma + PostgreSQL, audit y Playwright E2E) · Dockerfile multi-stage + GHCR · Azure Container Apps + Azure Database for PostgreSQL Flexible Server (`brazilsouth`)

---

## Estructura

```text
.github/workflows/
  ci.yml                CI: format, lint, typecheck, tests, Prisma/Postgres, audit y E2E
  deploy-api.yml        CD: build Docker multi-stage → GHCR → Azure Container Apps
apps/
  api/                  API REST (Express 5 + Prisma 6)
    Dockerfile          Imagen multi-stage con prisma migrate deploy al arrancar
    prisma/             schema, migraciones y seed
    src/
      config/           env, auth, business-rules, exercises
      jobs/             schedulers diarios (cuotas y avisos de vencimiento)
      middlewares/      requireAuth, requireRole, requireOnboarding, rate-limit, error-handler
      modules/          access, audit, auth, billing, exercises, health, members,
                        notifications, password, payroll, prices, progress, qr,
                        routines, schedules, shifts, trainer-students, trainers, users
    test/               tests unitarios y de integración HTTP
  web/                  Frontend (React + Vite)
e2e/                    Tests end-to-end con Playwright
docs/                   Plan, backlog y guía de arquitectura
```

---

## Requisitos

- Node.js 22 o superior (`.nvmrc`)
- pnpm 10 (`corepack enable`)
- Docker Desktop (para PostgreSQL, Redis y Mailhog)

---

## Puesta en marcha local

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- **Web:** http://localhost:5173
- **API:** http://localhost:4000/api (salud: `/api/health` y `/api/health/ready`)
- **Documentación de la API (Swagger):** http://localhost:4000/api/docs
- **Mailhog (emails de desarrollo):** http://localhost:8025

> Si ya tenés un PostgreSQL local ocupando el puerto `5432`, podés mapear el de Docker a `5433` en un archivo local `docker-compose.override.yml` (ignorado por git) y actualizar el puerto en `apps/api/.env`.

---

## Usuarios de prueba (seed)

Contraseña de todos: `Gymtonic123`

| Email                          | Rol           | Situación                               |
| ------------------------------ | ------------- | --------------------------------------- |
| admin@gymtonic.local           | Administrador | Acceso total                            |
| laura.gomez@gymtonic.local     | Entrenador    | Alumnos: Juan, Sofía                    |
| diego.ruiz@gymtonic.local      | Entrenador    | Alumnos: Martín, Carla                  |
| juan.perez@gymtonic.local      | Alumno        | Al día (`ALLOWED`)                      |
| sofia.lopez@gymtonic.local     | Alumno        | Cuota vence en 3 días (`ALLOWED` aviso) |
| martin.diaz@gymtonic.local     | Alumno        | Adeuda 1 cuota (`WARNED`)               |
| carla.fernandez@gymtonic.local | Alumno        | Adeuda 2 cuotas (`DENIED`)              |
| nuevo.alumno@gymtonic.local    | Alumno        | Pendiente de onboarding                 |

---

## Endpoints implementados (resumen)

- **Salud:** `GET /api/health`, `GET /api/health/ready`
- **Auth y contraseñas:** `POST /api/auth/login|refresh|logout`, `GET /api/auth/me`, `POST /api/auth/forgot-password|reset-password|change-password`
- **Alumno (`/api/me/...`):**
  - Onboarding, horarios y entrenador: `GET|POST /api/me/onboarding`, `CRUD /api/me/schedules`, `PUT /api/me/trainer`, `GET /api/trainers`
  - Rutinas, historial y PDF: `GET /api/me/routines`, `GET /api/me/routines/:id`, `GET /api/me/routines/:id/pdf`, `POST|DELETE /api/me/routines/checks`, `GET /api/me/history`
  - Progreso, cuotas y QR: `CRUD /api/me/progress`, `PATCH /api/me/profile`, `GET /api/me/invoices`, `POST /api/billing/invoices/:id/checkout`, `GET /api/me/qr`
- **Entrenador (`/api/trainer/...`):**
  - Alumnos y rutinas: `GET /api/trainer/students`, `GET /api/trainer/students/:id`, `CRUD /api/trainer/routines`, `GET /api/trainer/routines/:id/pdf`
  - Fichaje y salario: `POST /api/trainer/shifts/check-in|check-out`, `GET /api/trainer/shifts`, `GET /api/trainer/salary`, `GET /api/trainer/payrolls`
- **Ejercicios (ExerciseDB proxy + caché):** `GET /api/exercises`, `GET /api/exercises/filters`, `GET /api/exercises/:id`
- **Recepción y webhook:** `POST /api/access/scan`, `POST /api/billing/webhooks/mercadopago` (firma HMAC)
- **Administrador (`/api/admin/...`):**
  - Usuarios, auditoría y QR: `CRUD /api/admin/users`, `PATCH /api/admin/users/:id/role|status`, `GET /api/admin/audit-logs`, `POST /api/admin/members/:id/qr/rotate`
  - Precios, cuotas y pagos: `GET|POST /api/admin/prices`, `POST /api/admin/billing/jobs/run`, `POST /api/admin/payments/manual`, `POST /api/admin/payments/:id/refund`, `GET /api/admin/members/payments-status`, `GET /api/admin/members/:id/account`
  - Accesos, turnos y nómina: `GET /api/admin/access-logs`, `GET /api/admin/shifts`, `GET /api/admin/payroll`, `POST /api/admin/payroll/generate`, `POST /api/admin/payroll/:id/pay`

---

## Scripts

| Comando                        | Descripción                            |
| ------------------------------ | -------------------------------------- |
| `pnpm dev`                     | API y Web en modo desarrollo           |
| `pnpm build`                   | Build de todos los paquetes            |
| `pnpm typecheck`               | Chequeo de tipos (TypeScript)          |
| `pnpm lint`                    | ESLint en todo el monorepo             |
| `pnpm format` / `format:check` | Formatear o verificar con Prettier     |
| `pnpm test`                    | Tests unitarios e integración (Vitest) |
| `pnpm test:e2e`                | Tests E2E con Playwright               |
| `pnpm db:up` / `pnpm db:down`  | Levantar o bajar Docker Compose        |
| `pnpm db:migrate`              | Crear o aplicar migraciones            |
| `pnpm db:seed`                 | Reiniciar la base con datos de prueba  |
| `pnpm db:studio`               | Abrir Prisma Studio                    |

---

## Deploy (Azure)

La API se empaqueta con [`apps/api/Dockerfile`](apps/api/Dockerfile) (multi-stage sobre `node:22-alpine`), aplicando `prisma migrate deploy` automáticamente en cada arranque mediante `docker-entrypoint.sh`.

- **Registro de imágenes:** GitHub Container Registry (`ghcr.io/santinimartin/gymtonic-api`)
- **Compute:** Azure Container Apps (`gymtonic-api`, escala `0 → 2`, HTTPS automático)
- **Base de datos:** Azure Database for PostgreSQL – Flexible Server (`gymtonic-pg-ms26`, SSL `require`, backups automáticos de 7 días)

---

## Avance del backend (28 / 35 issues)

- [x] **Fase 1:** monorepo, Docker Compose, ESLint/Prettier, schema de Prisma y seed
- [x] **Fase 2:** auth JWT/refresh, RBAC, recuperación de contraseña, auditoría y ABM de usuarios
- [x] **Fase 3:** onboarding del alumno, horarios ABM y elección de entrenador
- [x] **Fase 4:** ExerciseDB proxy/caché y rutinas (alumno, entrenador, historial y PDF)
- [x] **Fase 5:** línea de progreso del alumno
- [x] **Fase 6:** precios, generación de cuotas, pagos manuales/reintegros, checkout simulado + webhook HMAC y estado de cuenta
- [ ] **Fase 7:** acceso por QR con morosidad y avisos _(hecho `#22`, `#23`, `#25`; falta `#24`)_
- [x] **Fase 8:** fichaje de entrenadores, salario y nómina admin
- [ ] **Fase 9:** dashboard y exportación a Excel _(`#29`, `#30`)_
- [ ] **Fase 10:** PWA backend _(`#31`, `#32`)_
- [ ] **Fase 11:** calidad y deploy _(hecho CI `#35` y deploy Azure `#36`; falta Swagger `#33` y tests DB `#34`)_
