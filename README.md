# Gym Tonic

App de gestión de gimnasio con tres roles (**alumno**, **entrenador** y **administrador**): rutinas personalizadas con ejercicios de [ExerciseDB](https://github.com/exercisedb/exercisedb-api) y descarga en PDF, seguimiento de progreso, cuotas y pagos (manuales y checkout simulado con webhook firmado), acceso por QR rotativo con control de morosidad, fichaje y nómina de entrenadores, dashboard con exportación a Excel y soporte PWA.

- **Plan completo:** [`docs/PLAN.md`](docs/PLAN.md)
- **Backlog del backend (issues por fase):** [`docs/BACKLOG-BACKEND.md`](docs/BACKLOG-BACKEND.md)
- **Backlog y plan del frontend:** [`docs/BACKLOG-FRONTEND.md`](docs/BACKLOG-FRONTEND.md) · [`PLAN-FRONTEND.md`](PLAN-FRONTEND.md)
- **Arquitectura del backend (DTO + Repository):** [`docs/ARQUITECTURA-BACKEND.md`](docs/ARQUITECTURA-BACKEND.md)
- **API en producción (Azure):** `https://gymtonic-api.lemonhill-a3b19c40.brazilsouth.azurecontainerapps.io/api/health/ready`
- **Web en producción (Azure):** `https://gymtonic-web.lemonhill-a3b19c40.brazilsouth.azurecontainerapps.io` (más detalles en [Deploy](#deploy-azure))

Ramas: `develop` (rama por defecto / integración) y `main` (estable). Las tareas se trabajan en `feature/<issue>-descripcion` desde `develop`.

---

## Stack

- **API (`apps/api`):** Express 5 · TypeScript · Prisma 6 · PostgreSQL 16 · pino · argon2 · JWT · pdfkit · sharp · nodemailer · patrón DTO + Repository
- **Web (`apps/web`):** Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 con tokens de diseño `--gt-*` · lucide-react. Sesión con access token en memoria + refresh en cookie httpOnly; las llamadas van a `/api/*` del mismo origen y Next las reenvía a la API (rewrites)
- **Testing y calidad:** Vitest + Supertest en la API (84 archivos / 886 tests) · Vitest + Testing Library en el web (6 archivos / 47 tests) · Playwright E2E · ESLint · Prettier
- **Infra local:** Docker Compose (PostgreSQL 16, Redis 7, Mailhog)
- **CI / CD y Cloud:** GitHub Actions (`ci.yml` con lint, Prettier, typecheck, Vitest, Prisma + PostgreSQL, audit y Playwright E2E) · Dockerfile multi-stage + GHCR · Azure Container Apps + Azure Database for PostgreSQL Flexible Server (`brazilsouth`)

---

## Estructura

```text
.github/workflows/
  ci.yml                CI: format, lint, typecheck, tests, Prisma/Postgres, audit y E2E
  deploy-api.yml        CD de la API: build Docker multi-stage → GHCR → Azure Container Apps
  deploy-web.yml        CD del web: build Docker (Next standalone) → GHCR → Azure Container Apps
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
  web/                  Frontend (Next.js 16, App Router)
    Dockerfile          Imagen multi-stage (salida `standalone`) para Azure Container Apps
    public/assets/      Imágenes y marca
    src/
      app/              Rutas: login, forgot/reset-password, onboarding, member, trainer, admin, ui-kit
      components/       AppShell, AccountModal, ThemeSwitch, ui/ (kit), auth/, schedule/
      lib/              api (fetch + refresh), auth-context, theme-context, navegación y utilidades
    test/               Tests unitarios (Vitest + Testing Library)
e2e/                    Tests end-to-end con Playwright (login por rol, alta, rutina y recepción)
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

- **Web:** http://localhost:5173 (redirige a `/login`)
- **API:** http://localhost:4000/api (salud: `/api/health` y `/api/health/ready`)
- **Documentación de la API (Swagger):** http://localhost:4000/api/docs
- **Mailhog (emails de desarrollo):** http://localhost:8025

> Si ya tenés un PostgreSQL, Redis u otro servicio local ocupando los puertos `5432` o `6379`, mapeá los de Docker a otros (por ejemplo `5434` y `6380`) en un archivo local `docker-compose.override.yml` (ignorado por git) y actualizá los puertos en `apps/api/.env`.

### Variables de entorno del web

El frontend usa una sola variable propia y ninguna `NEXT_PUBLIC_*`: el navegador nunca conoce la URL de la API.

| Variable           | Por defecto             | Uso                                                                 |
| ------------------ | ----------------------- | ------------------------------------------------------------------- |
| `API_INTERNAL_URL` | `http://localhost:4000` | A dónde reenvía el web las rutas `/api/*`. Se fija **al compilar**. |

En desarrollo no hace falta configurarla; para cambiarla, copiá `apps/web/.env.example` a `apps/web/.env.local`.

### Tests end-to-end

Necesitan PostgreSQL con las migraciones y el seed aplicados (`pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`). Playwright levanta la API y el web.

```bash
pnpm exec playwright install chromium   # solo la primera vez
pnpm test:e2e
```

Con Google Chrome instalado se puede evitar la descarga usando `E2E_BROWSER_CHANNEL=chrome`. Cubren el login y la redirección por rol, el alta del socio hasta su pase QR, la rutina con su historial, y la recepción (acceso permitido, con aviso y denegado, y cobro en caja). Cada test crea sus datos o los deja como estaban.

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
- **Ejercicios (catálogo importado de ExerciseDB):** `GET /api/exercises`, `GET /api/exercises/filters`, `GET /api/exercises/:id`
  - La búsqueda y los filtros salen de la base. En producción la API importa el catálogo al arrancar si le faltan ejercicios (`EXERCISES_SYNC_ON_START`); a mano: `pnpm --filter @gymtonic/api exercises:sync`.
- **Recepción y webhook:** `POST /api/access/scan`, `POST /api/billing/webhooks/mercadopago` (firma HMAC)
- **Administrador (`/api/admin/...`):**
  - Usuarios, auditoría y QR: `CRUD /api/admin/users`, `PATCH /api/admin/users/:id/role|status`, `GET /api/admin/audit-logs`, `POST /api/admin/members/:id/qr/rotate`
  - Precios, cuotas y pagos: `GET|POST /api/admin/prices`, `POST /api/admin/billing/jobs/run`, `POST /api/admin/payments/manual`, `POST /api/admin/payments/:id/refund`, `GET /api/admin/members/payments-status`, `GET /api/admin/members/:id/account`
  - Accesos, turnos y nómina: `GET /api/admin/access-logs`, `GET /api/admin/shifts`, `GET /api/admin/payroll`, `POST /api/admin/payroll/generate`, `POST /api/admin/payroll/:id/pay`

---

## Scripts

| Comando                        | Descripción                            |
| ------------------------------ | -------------------------------------- |
| `pnpm dev`                     | API (4000) y Web (5173) en desarrollo  |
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

Dos Container Apps en el mismo entorno (`env-gymtonic`, grupo de recursos `rg-gymtonic`), con imágenes publicadas en GitHub Container Registry:

| Servicio | Imagen                               | Dockerfile                                   | Workflow                                             |
| -------- | ------------------------------------ | -------------------------------------------- | ---------------------------------------------------- |
| API      | `ghcr.io/santinimartin/gymtonic-api` | [`apps/api/Dockerfile`](apps/api/Dockerfile) | [`deploy-api.yml`](.github/workflows/deploy-api.yml) |
| Web      | `ghcr.io/santinimartin/gymtonic-web` | [`apps/web/Dockerfile`](apps/web/Dockerfile) | [`deploy-web.yml`](.github/workflows/deploy-web.yml) |

- **API:** multi-stage sobre `node:22-alpine`; aplica `prisma migrate deploy` en cada arranque (`docker-entrypoint.sh`). Escala `0 → 2`, HTTPS automático.
- **Web:** Next.js en modo `standalone`. El navegador solo habla con el web (mismo origen) y este reenvía `/api/*` a la API, así la cookie de refresh funciona sin CORS. La URL de la API se fija al compilar con el build-arg `API_INTERNAL_URL`.
- **Base de datos:** Azure Database for PostgreSQL – Flexible Server (`gymtonic-pg-ms26`, SSL `require`, backups automáticos de 7 días).

Publicar y actualizar: al hacer push a `develop` los workflows construyen y publican las imágenes en GHCR. Como el repo no tiene `AZURE_CREDENTIALS` (la suscripción de estudiante no permite crear el Service Principal), la actualización en Azure se hace con Azure CLI (`az login` previo):

```bash
pnpm deploy:azure        # API y web
pnpm deploy:azure web    # solo el web
pnpm deploy:azure api    # solo la API
```

Build local de la imagen web:

```bash
docker build -f apps/web/Dockerfile   --build-arg API_INTERNAL_URL=https://<url-de-la-api> -t gymtonic-web .
```

**HTTPS:** la cámara del kiosco QR y la instalación como PWA solo funcionan con HTTPS. Azure Container Apps lo provee en su dominio.

### Alternativa: web en Vercel

1. Importar el repositorio y elegir `apps/web` como _Root Directory_ (Vercel detecta Next.js y pnpm).
2. Definir `API_INTERNAL_URL` con la URL pública HTTPS de la API antes del primer build.
3. En la API, apuntar `WEB_BASE_URL` al dominio de Vercel (se usa en los enlaces de los correos).

---

## Créditos del catálogo de ejercicios

Los nombres, las instrucciones y las imágenes de los ejercicios provienen de [ExerciseDB](https://github.com/ExerciseDB/exercisedb-api) (© AscendAPI) y conservan los derechos de sus autores. Las traducciones al español son de este proyecto, que tiene fines académicos; antes de usarlo en un gimnasio real hay que confirmar los términos de uso con ExerciseDB.

## Avance

### Backend (34 / 35 issues)

- [x] **Fase 1:** monorepo, Docker Compose, ESLint/Prettier, schema de Prisma y seed
- [x] **Fase 2:** auth JWT/refresh, RBAC, recuperación de contraseña, auditoría y ABM de usuarios
- [x] **Fase 3:** onboarding del alumno, horarios ABM y elección de entrenador
- [x] **Fase 4:** ExerciseDB proxy/caché y rutinas (alumno, entrenador, historial y PDF)
- [x] **Fase 5:** línea de progreso del alumno
- [x] **Fase 6:** precios, generación de cuotas, pagos manuales/reintegros, checkout simulado + webhook HMAC y estado de cuenta
- [x] **Fase 7:** acceso por QR con morosidad, notificaciones y avisos
- [x] **Fase 8:** fichaje de entrenadores, salario y nómina admin
- [x] **Fase 9:** dashboard y exportación a Excel
- [x] **Fase 10:** PWA backend (Web Push y sincronización offline)
- [x] **Fase 11:** calidad y deploy _(Swagger `#33`, tests con DB `#34`, CI `#35` y deploy Azure `#36`)_

### Frontend (Next.js)

- [x] Base Next.js, tokens de diseño y kit de UI (`/ui-kit`)
- [x] Autenticación, AppShell por rol y pantallas de login, recuperar y restablecer contraseña
- [x] Onboarding del alumno en 2 pasos (horarios + entrenador)
- [x] Home del alumno con QR rotativo, rutinas con historial, progreso, horarios y cuotas
- [x] Catálogo de ejercicios en español, para alumnos y entrenadores
- [x] Panel del entrenador: alumnos, armador de rutinas, fichaje y sueldo
- [x] Panel del administrador: dashboard con exportación a Excel, usuarios y disponibilidad de entrenadores, pagos y cuotas, nómina con turnos manuales, kiosco QR y auditoría
- [x] PWA instalable, checks sin conexión y notificaciones push
- [x] Tests end-to-end de los flujos por rol, CI y configuración de deploy
