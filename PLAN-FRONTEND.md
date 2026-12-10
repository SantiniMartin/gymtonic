# Plan de trabajo: Frontend de Gym Tonic (Next.js + Diseño Figma)

Plan incremental en equipo para implementar el frontend completo en `apps/web` usando **Next.js (App Router)** conectado a todos los endpoints reales de `apps/api` y fiel al sistema de diseño de **66 frames en Figma** (pantallas `01` a `29`, vistas mobile `M01`–`M03` y hoja `Componentes UI`, en Modo Oscuro y Modo Claro).

---

## 1. Decisiones técnicas y arquitectura

- **Framework:** **Next.js (App Router)** con React 19 y TypeScript en `apps/web` (migrando el esqueleto inicial de Vite).
- **Puerto local:** `5173` (`next dev -p 5173`) para mantener compatibilidad directa y cero cambios en `CORS_ORIGINS`, `WEB_BASE_URL`, `playwright.config.ts`, `.env.example`, GitHub Actions CI y Azure.
- **Proxy API integrado:** `rewrites()` en `next.config.ts` redirige `/api/:path*` hacia `API_INTERNAL_URL` (`http://localhost:4000/api/:path*` en local o la URL de Azure en producción), evitando CORS y permitiendo cookies `httpOnly` (`gt_refresh`) en el mismo origen.
- **Estado y cliente HTTP simples:** sin sobre-ingeniería (sin Redux/Zustand complejos); `AuthContext` liviano, `ThemeProvider` (Modo Oscuro / Modo Claro persistido) y un único cliente `src/lib/api.ts` con Bearer token en memoria y refresh transparente ante respuestas `401`.
- **Sistema visual Figma (66 frames):**
  - **Tipografías (`next/font/google`):** `Space Grotesk` (títulos y encabezados), `Roboto` (interfaz y tablas) y `JetBrains Mono` (importes, pesos, cronómetros, IDs `ExerciseDB` y tokens QR).
  - **Doble tema completo:** Modo Oscuro (`#0E1012` / `#0B0D0F` / `#14181D` + acento Lima Volt `#D4FF00`) y Modo Claro con tokens CSS en Tailwind CSS v4 (`@tailwindcss/postcss`).
  - **Diseño responsive para el gimnasio:** Sidebar fijo de `240px` en Desktop (`1600×1080`) y barra de navegación inferior + bottom-sheets táctiles en Mobile (`390×844`, vistas `M01`, `M02`, `M03`) para que el socio use el QR en recepción y marque series en sala desde el celular.
- **Dependencias principales de `apps/web`:** `next`, `react`, `react-dom`, `tailwindcss` v4 (`@tailwindcss/postcss`), `lucide-react`, `qrcode.react` (QR rotativo del socio), `html5-qrcode` (escáner de cámara en vivo en recepción) y `recharts` (gráficos de progreso físico y dashboard ejecutivo).

---

## 2. Estructura de rutas en `apps/web/src`

```text
apps/web/
├─ next.config.ts                    # rewrite /api/:path* → API backend
├─ postcss.config.mjs                # @tailwindcss/postcss (Tailwind v4)
├─ tsconfig.json
├─ package.json
└─ src/
   ├─ lib/
   │  ├─ api.ts                      # fetch wrapper + Bearer token + auto-refresh en 401
   │  ├─ auth-context.tsx            # sesión actual, login, logout y guards por rol/onboarding
   │  ├─ theme-context.tsx           # Modo Oscuro / Modo Claro sincronizado con CSS variables
   │  ├─ audit-format.ts             # traductor legible en español de eventos y diffs de auditoría
   │  └─ offline-checks.ts           # cola offline de checks de rutina + sync batch (#32)
   ├─ components/
   │  ├─ ui/                         # Button, Card, Input, Select, Badge, Modal, Drawer, Tabs, Pagination, DumbbellLoader
   │  ├─ AppShell.tsx                # Sidebar Desktop (240px) + Bottom Nav Mobile (<768px) + pie de usuario
   │  ├─ AccountSecurityModal.tsx    # Figma 23: perfil, cambio de contraseña, tema y cerrar sesión
   │  ├─ NotificationsPopover.tsx    # Figma 23: bandeja "Avisos" in-app (#24)
   │  └─ ExerciseDetailPanel.tsx     # Visor GIF animado ExerciseDB (panel lateral / modal / bottom-sheet M03)
   └─ app/
      ├─ manifest.ts                 # Web App Manifest PWA
      ├─ layout.tsx                  # Fuentes Figma + ThemeProvider + AuthProvider
      ├─ page.tsx                    # Redirección inteligente según rol y onboardingCompleted
      ├─ login/page.tsx              # Figma 01 · Login
      ├─ forgot-password/page.tsx    # Figma 02 · Recuperar contraseña
      ├─ reset-password/page.tsx     # Figma 03 · Nueva contraseña
      ├─ onboarding/page.tsx         # Figma 04 + 29 · Alta en 2 pasos (birthDate, horarios, entrenador)
      ├─ member/
      │  ├─ layout.tsx               # RequireRole(['MEMBER']) + RequireOnboarding
      │  ├─ page.tsx                 # Figma 05 + M01 · Inicio del socio y Pase QR rotativo
      │  ├─ routines/page.tsx        # Figma 06 + 21 + M02 + M03 · Mis rutinas, checks, GIF, PDF e Historial
      │  ├─ exercises/page.tsx       # Figma 20 · Catálogo de ejercicios ExerciseDB
      │  ├─ progress/page.tsx        # Figma 07 · Mi evolución y progreso (Recharts)
      │  ├─ schedules/page.tsx       # Figma 08 + 29 · Horarios semanales y cambio de entrenador
      │  └─ invoices/page.tsx        # Figma 09 · Mis cuotas y checkout simulado
      ├─ trainer/
      │  ├─ layout.tsx               # RequireRole(['TRAINER']) + indicador global de turno abierto
      │  ├─ page.tsx                 # Figma 10 · Mis alumnos asignados (tabs Rutina activa | Evolución física)
      │  ├─ routines/page.tsx        # Figma 22 · Gestión y listado de rutinas creadas
      │  ├─ routines/[id]/page.tsx   # Figma 11 · Constructor de rutinas + buscador ExerciseDB (y /new)
      │  ├─ exercises/page.tsx       # Figma 20 · Catálogo de ejercicios ExerciseDB
      │  ├─ shifts/page.tsx          # Figma 12 · Fichaje de turnos con cronómetro en vivo
      │  └─ salary/page.tsx          # Figma 13 · Mi salario y liquidaciones
      └─ admin/
         ├─ layout.tsx               # RequireRole(['ADMIN'])
         ├─ page.tsx                 # Figma 14 · Dashboard administrativo y exportar Excel (.xlsx)
         ├─ users/page.tsx           # Figma 15 + 26 · Usuarios, edición entrenador, reasignación y rotación QR
         ├─ payments/page.tsx        # Figma 16 + 27 · Mesa de entrada, cuenta corriente, tarifas y reintegros
         ├─ payroll/page.tsx         # Figma 17 + 28 · Nómina entrenadores y drawer corrección de turnos
         ├─ access/page.tsx          # Figma 18 + 24 + 25 · Kiosco Recepción QR cámara (ALLOWED/WARNED/DENIED)
         └─ audit/page.tsx           # Figma 19 · Auditoría administrativa legible en español (Antes → Ahora)
```

---

## 3. Fases e Issues de trabajo en equipo

Listado completo con enlaces y estado en [docs/BACKLOG-FRONTEND.md](docs/BACKLOG-FRONTEND.md) y en GitHub (`label:frontend`). Cada tarea se desarrolla en su propia rama desde `develop` (`feature/<n>-descripcion-corta`) abriendo PR hacia `develop` con `Closes #<n>`. Una vez completada la **Fase 12 (`#73`–`#75`)**, todos los integrantes pueden tomar issues de **Socio, Entrenador, Admin y PWA en paralelo sin pisarse archivos**.

### Fase 12 · Base Next.js, UI Kit y Auth (Frontend)

- [x] **[#73](https://github.com/SantiniMartin/gymtonic/issues/73)** — Migración de `apps/web` a Next.js (App Router), fuentes, sistema de temas Figma (Oscuro/Claro) y UI Kit base (`Componentes UI` + `Loading · Mancuerna`).
- [ ] **[#74](https://github.com/SantiniMartin/gymtonic/issues/74)** — Cliente HTTP con auto-refresh, `AuthContext`, guards por rol, `AppShell` responsive y pantallas `01 · Login`, `02 · Recuperar contraseña` y `03 · Nueva contraseña`.
- [ ] **[#75](https://github.com/SantiniMartin/gymtonic/issues/75)** — Modal `23 · Mi cuenta y seguridad` (perfil, cambio de contraseña, switch de tema, logout) y popover de `Avisos` in-app (`GET/PATCH /api/notifications`).

### Fase 13 · Onboarding y Portal del Socio (Frontend)

- [ ] **[#76](https://github.com/SantiniMartin/gymtonic/issues/76)** — `04 · Bienvenida` + `29`: Onboarding en 2 pasos (fecha de nacimiento, franjas horarias y elección de entrenador compatible).
- [ ] **[#77](https://github.com/SantiniMartin/gymtonic/issues/77)** — `05 · Inicio del socio` + `M01`: Home del socio y Pase QR rotativo cada ~50s con `qrcode.react` y token manual de respaldo.
- [ ] **[#78](https://github.com/SantiniMartin/gymtonic/issues/78)** — `20 · Catálogo de ejercicios · ExerciseDB`: Biblioteca filtrable y paginada con ficha técnica y reproductor GIF animado (reutilizable en Socio y Entrenador).
- [ ] **[#79](https://github.com/SantiniMartin/gymtonic/issues/79)** — `06 · Mis rutinas` + `21 · Historial` + `M02` + `M03`: Rutinas activas, checks individuales y de día completo, visor/bottom-sheet GIF, descarga PDF y drawer de historial por fechas.
- [ ] **[#80](https://github.com/SantiniMartin/gymtonic/issues/80)** — `07 · Mi progreso`: KPIs físicos, gráfico evolutivo Peso/IMC en Recharts y ABM completo de mediciones (crear, editar, eliminar).
- [ ] **[#81](https://github.com/SantiniMartin/gymtonic/issues/81)** — `08 · Horarios y entrenador` + `29`: Grilla semanal Lun–Sáb, modal ABM de franjas horarias y cambio de entrenador con % de compatibilidad.
- [ ] **[#82](https://github.com/SantiniMartin/gymtonic/issues/82)** — `09 · Cuotas y pagos`: Estado de membresía, historial de cuotas y panel de checkout de pago simulado (webhook HMAC).

### Fase 14 · Panel del Entrenador (Frontend)

- [ ] **[#83](https://github.com/SantiniMartin/gymtonic/issues/83)** — `10 · Alumnos del entrenador`: Lista buscable con filtros rápidos y ficha integral del socio con pestañas `Rutina activa` y `Evolución física`.
- [ ] **[#84](https://github.com/SantiniMartin/gymtonic/issues/84)** — `22 · Gestión de rutinas` + `11 · Constructor de rutinas`: Bandeja de planes (activas/inactivas, activar/desactivar, PDF, eliminar) y constructor completo (fechas, descripción, días, orden de ejercicios, notas al alumno y buscador ExerciseDB con preview GIF).
- [ ] **[#85](https://github.com/SantiniMartin/gymtonic/issues/85)** — `12 · Fichaje de turnos` + `13 · Salario y liquidaciones`: Cronómetro en vivo, indicador global de turno abierto en sidebar, Check-in/Check-out, cálculo salarial del período e histórico de recibos.

### Fase 15 · Administración y Recepción QR (Frontend)

- [ ] **[#86](https://github.com/SantiniMartin/gymtonic/issues/86)** — `14 · Dashboard administrativo`: KPIs del período, gráfico comparativo _Ingresos vs. Nómina_ (Recharts), barras de _Estado de cartera_ y descarga de reportes `.xlsx`.
- [ ] **[#87](https://github.com/SantiniMartin/gymtonic/issues/87)** — `15 · Usuarios y roles` + `26 · Edición Entrenador`: ABM de usuarios, switch de estado, baja lógica, reasignación obligatoria de cartera al cambiar rol de entrenador, rotación forzada de QR de socio y edición de tarifas/perfil del entrenador.
- [ ] **[#88](https://github.com/SantiniMartin/gymtonic/issues/88)** — `16 · Pagos y cuotas` + `27 · Tarifas y reintegros`: Estado de cuenta de socios con filtros de morosidad, ejecución de job mensual, cobro manual (`CASH`/`TRANSFER`), historial de pagos, modal de precios con vigencia y modal de reintegro auditado.
- [ ] **[#89](https://github.com/SantiniMartin/gymtonic/issues/89)** — `17 · Nómina de entrenadores` + `28 · Corrección de turnos`: Generación/recálculo de nómina mensual, pago de liquidaciones y drawer lateral para revisar y corregir turnos fichados de entrenadores.
- [ ] **[#90](https://github.com/SantiniMartin/gymtonic/issues/90)** — `18 + 24 + 25 · Recepción QR cámara`: Kiosco con lector de cámara en vivo (`html5-qrcode`) + ingreso manual de token, tarjetas de estado `ALLOWED` (verde), `WARNED` (ámbar) y `DENIED` (rojo con derivación a cobro) e historial de accesos del día.
- [ ] **[#91](https://github.com/SantiniMartin/gymtonic/issues/91)** — `19 · Auditoría del sistema`: Tabla filtrable por módulo, responsable, rango `Desde/Hasta` y paginación, con panel lateral legible en español comparando `Valor anterior → Nuevo valor` (sin JSON crudo).

### Fase 16 · PWA, Offline, E2E y Deploy (Frontend)

- [ ] **[#92](https://github.com/SantiniMartin/gymtonic/issues/92)** — PWA instalable (`manifest.ts` + Service Worker), sincronización offline en lote de checks en sala (`POST /api/me/routines/checks/batch`) y suscripción Web Push VAPID (`/api/push/*`).
- [ ] **[#93](https://github.com/SantiniMartin/gymtonic/issues/93)** — Suite E2E con Playwright para los flujos críticos de los 3 roles, verificación completa de CI (`format:check`, `lint`, `typecheck`, `test`, `build`, `test:e2e`) y configuración de deploy de `apps/web`.
