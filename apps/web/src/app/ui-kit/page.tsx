'use client';

import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Layers, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Drawer,
  DumbbellLoader,
  Input,
  Modal,
  Pagination,
  Select,
  Tabs,
  ThemeToggle,
} from '@/components/ui';

type HealthResponse = {
  status: string;
  uptime: number;
  timestamp: string;
};

type DemoTab = 'botones' | 'formularios' | 'carga';

const DEMO_TABS = [
  { id: 'botones' as const, label: 'Acciones y estados', count: 6 },
  { id: 'formularios' as const, label: 'Campos y filtros', count: 2 },
  { id: 'carga' as const, label: 'Loading · Mancuerna' },
];

const ROLE_MODULES = [
  {
    code: 'MEMBER',
    title: 'Portal del Socio',
    badge: '05–09 · M01–M03',
    items: [
      'Pase QR rotativo en vivo',
      'Mis rutinas, checks en sala y PDF',
      'Catálogo ExerciseDB con GIF',
      'Evolución física, horarios y cuotas',
    ],
  },
  {
    code: 'TRAINER',
    title: 'Panel del Entrenador',
    badge: '10–13 · 22',
    items: [
      'Ficha integral de alumnos asignados',
      'Constructor de rutinas + ExerciseDB',
      'Fichaje de turnos con cronómetro',
      'Liquidaciones salariales del período',
    ],
  },
  {
    code: 'ADMIN',
    title: 'Administración y Recepción',
    badge: '14–19 · 24–28',
    items: [
      'Dashboard ejecutivo y reportes Excel',
      'ABM de usuarios, tarifas y reintegros',
      'Nómina y corrección de turnos',
      'Kiosco QR cámara y auditoría legible',
    ],
  },
];

export default function UiKitPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);

  const [activeTab, setActiveTab] = useState<DemoTab>('botones');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('isquiotibiales');

  const handleRefreshHealth = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const res = await api<HealthResponse>('/health');
      setHealth(res);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Error de conexión');
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    api<HealthResponse>('/health')
      .then((res) => {
        if (!cancelled) setHealth(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setHealth(null);
          setHealthError(err instanceof Error ? err.message : 'Error de conexión');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingHealth(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      {/* Cabecera de marca + switch de tema */}
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="mb-2 flex items-center gap-2.5">
            <Badge variant="accent" mono size="sm">
              CLUB DE ENTRENAMIENTO
            </Badge>
            <Badge variant="neutral" mono size="sm">
              NEXT.JS · FIGMA UI KIT
            </Badge>
          </div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-3xl font-bold tracking-tight text-text sm:text-4xl">
              Gym Tonic
            </h1>
            <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
          </div>
          <p className="mt-1 text-sm text-text-muted">
            Base Next.js App Router y sistema de diseño Figma (Modo Oscuro / Modo Claro).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleRefreshHealth()}
            loading={checkingHealth}
            leftIcon={<RefreshCw className="size-3.5" />}
          >
            Verificar API
          </Button>
        </div>
      </header>

      {/* Estado en vivo del proxy /api/health -> :4000 */}
      <Card className="mb-8" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text">
              <Activity className="size-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-text">Estado de la API</h2>
              {checkingHealth && !health && (
                <p className="text-xs text-text-muted">Consultando /api/health…</p>
              )}
              {healthError && (
                <p className="text-xs text-danger-text">
                  No se pudo conectar con la API ({healthError}).
                </p>
              )}
              {health && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-success-text">
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  <span>API en línea — {new Date(health.timestamp).toLocaleString('es-AR')}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {health ? (
              <Badge variant="success" dot mono>
                ONLINE · /api/health
              </Badge>
            ) : checkingHealth ? (
              <Badge variant="neutral" mono>
                VERIFICANDO…
              </Badge>
            ) : (
              <Badge variant="danger" dot mono>
                OFFLINE
              </Badge>
            )}
          </div>
        </div>
      </Card>

      {/* Módulos por rol */}
      <section aria-label="Módulos del sistema" className="mb-8 grid gap-4 md:grid-cols-3">
        {ROLE_MODULES.map((mod) => (
          <Card key={mod.code} variant="default" padding="md">
            <CardHeader
              title={mod.title}
              subtitle={`Rol ${mod.code}`}
              action={
                <Badge variant="accent" mono size="sm">
                  {mod.badge}
                </Badge>
              }
            />
            <CardContent>
              <ul className="space-y-1.5 text-xs text-text-secondary">
                {mod.items.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-accent-text" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Catálogo interactivo de Componentes UI · Sistema GYM TONIC */}
      <Card padding="lg">
        <CardHeader
          title="Componentes UI · Sistema GYM TONIC"
          subtitle="Primitivas reutilizables alineadas con la hoja de componentes de Figma en Modo Oscuro y Modo Claro."
          action={
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Layers className="size-3.5" />}
                onClick={() => setModalOpen(true)}
              >
                Probar Modal
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<SlidersHorizontal className="size-3.5" />}
                onClick={() => setDrawerOpen(true)}
              >
                Probar Drawer
              </Button>
            </div>
          }
        />

        <Tabs
          items={DEMO_TABS}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Secciones del UI Kit"
          className="mb-6"
        />

        {activeTab === 'botones' && (
          <div className="space-y-6">
            <div>
              <p className="mb-3 font-mono text-xs text-text-muted">
                BOTONES (PRIMARY / SECONDARY / OUTLINE / GHOST / DANGER)
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary">Iniciar sesión</Button>
                <Button variant="secondary">Ver ejercicio</Button>
                <Button variant="outline">Exportar .xlsx</Button>
                <Button variant="ghost">Cancelar</Button>
                <Button variant="danger">Eliminar</Button>
                <Button variant="primary" loading>
                  Guardando
                </Button>
              </div>
            </div>

            <div>
              <p className="mb-3 font-mono text-xs text-text-muted">
                BADGES Y ESTADOS DE MOROSIDAD / RUTINAS
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent" dot>
                  Activa
                </Badge>
                <Badge variant="success" dot mono>
                  ALLOWED · Cuota al día
                </Badge>
                <Badge variant="warning" dot mono>
                  WARNED · Adeuda 1
                </Badge>
                <Badge variant="danger" dot mono>
                  DENIED · Bloqueado 2+
                </Badge>
                <Badge variant="info" mono>
                  6/6 completados
                </Badge>
                <Badge variant="neutral" mono>
                  #0586 · GIF LOOP
                </Badge>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <Pagination
                page={page}
                totalPages={5}
                totalItems={48}
                pageSize={10}
                onPageChange={setPage}
              />
            </div>
          </div>
        )}

        {activeTab === 'formularios' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Buscar ejercicio o socio"
              statusHint="ExerciseDB · 1300+"
              placeholder="Ej. Camilla de isquiotibiales o #0586"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
            />
            <Select
              label="Grupo muscular objetivo"
              statusHint="Filtro activo"
              value={muscleFilter}
              onChange={(e) => setMuscleFilter(e.target.value)}
              options={[
                { value: 'isquiotibiales', label: 'Isquiotibiales (Piernas)' },
                { value: 'pectorales', label: 'Pectorales (Empuje)' },
                { value: 'dorsales', label: 'Dorsales (Tracción)' },
              ]}
            />
          </div>
        )}

        {activeTab === 'carga' && (
          <div className="rounded-[12px] border border-border bg-bg-deep py-10">
            <DumbbellLoader label="Cargando…" size="lg" />
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Modal del Sistema GYM TONIC"
        subtitle="Soporta cierre con Escape, clic fuera y bloqueo de scroll."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              Confirmar
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-secondary">
          Base reutilizable para los modales de Figma: Mi cuenta y seguridad (23), Tarifas y
          reintegros (27) y Franjas horarias (29).
        </p>
      </Modal>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Drawer lateral · Ficha técnica"
        subtitle="Reutilizable en Historial (21), Edición de entrenador (26) y Corrección de turnos (28)."
        footer={
          <Button variant="primary" onClick={() => setDrawerOpen(false)}>
            Entendido
          </Button>
        }
      >
        <div className="space-y-4">
          <Badge variant="accent" mono>
            #0586 · Lying Leg Curl
          </Badge>
          <p className="text-sm text-text-secondary">
            En dispositivos móviles también admite{' '}
            <code className="font-mono">placement=&quot;bottom&quot;</code> para funcionar como
            Bottom-Sheet táctil (pantalla M03).
          </p>
        </div>
      </Drawer>
    </main>
  );
}
