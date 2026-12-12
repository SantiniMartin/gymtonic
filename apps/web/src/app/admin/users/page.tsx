'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';
import { ConfirmUserAction, type UserAction } from '@/components/admin/ConfirmUserAction';
import { UserForm } from '@/components/admin/UserForm';
import { Alert, Button, Card, cn, Drawer, Input, Pagination, Tabs } from '@/components/ui';
import { api, describeApiError, type Role } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { PAGE_SIZE, usersPath, type AdminUser, type UserPage } from '@/lib/users';

const WIDE = '(min-width: 1280px)';
const SEARCH_DEBOUNCE_MS = 350;

type Tab = 'ALL' | Role;
const TABS: { id: Tab; label: string }[] = [
  { id: 'ALL', label: 'Todos' },
  { id: 'MEMBER', label: 'Socios' },
  { id: 'TRAINER', label: 'Entrenadores' },
  { id: 'ADMIN', label: 'Admins' },
];

const ARS = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

function subscribeWide(onChange: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener?.('change', onChange);
  return () => media.removeEventListener?.('change', onChange);
}

/** `true` cuando hay lugar para el panel lateral; si no, se usa un drawer. */
const useIsWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

type ListResult = { key: string } & ({ data: UserPage } | { error: string });

function detailLines(user: AdminUser, trainers: AdminUser[]): string[] {
  if (user.role === 'TRAINER' && user.trainerProfile) {
    const { studentsCount, hourlyRate } = user.trainerProfile;
    return [
      `${studentsCount} ${studentsCount === 1 ? 'alumno' : 'alumnos'}`,
      `${ARS.format(hourlyRate)}/h`,
    ];
  }
  if (user.role === 'MEMBER') {
    const trainerId = user.memberProfile?.trainerId;
    const trainer = trainers.find((t) => t.id === trainerId);
    return [trainer ? trainer.fullName : 'Sin entrenador'];
  }
  return ['—'];
}

function statusLabel(user: AdminUser): string {
  if (user.status === 'INACTIVE') return 'Inactivo';
  return user.memberProfile && !user.memberProfile.onboardingCompleted
    ? 'Onboarding pendiente'
    : 'Activo';
}

const COLUMNS = 'md:grid md:grid-cols-[minmax(0,1.6fr)_90px_110px_minmax(0,1fr)_70px] md:gap-3';

/** Usuarios y roles (Figma 15 y 26). */
export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const wide = useIsWide();

  const [tab, setTab] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ search: '', page: 1 });
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [counts, setCounts] = useState<Partial<Record<Tab, number>>>({});
  const [trainers, setTrainers] = useState<AdminUser[]>([]);

  /** `formKey` vuelve a montar el formulario con los datos nuevos. */
  const [panel, setPanel] = useState<{ user: AdminUser | null; formKey: number }>({
    user: null,
    formKey: 0,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [action, setAction] = useState<UserAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Estables: Drawer y Modal restauran el scroll de la página según cuándo cambia `onClose`.
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const closeAction = useCallback(() => setAction(null), []);

  const showUser = (user: AdminUser | null) => setPanel((p) => ({ user, formKey: p.formKey + 1 }));

  useEffect(() => {
    const value = search.trim();
    const timer = setTimeout(() => {
      setQuery((q) => (q.search === value ? q : { search: value, page: 1 }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const path = usersPath({ role: tab === 'ALL' ? '' : tab, ...query });
  const key = `${path}#${version}`;

  useEffect(() => {
    let stale = false;
    api<UserPage>(path)
      .then((data) => {
        if (!stale) setResult({ key, data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ key, error: describeApiError(err, 'No se pudo cargar el directorio.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [path, key]);

  // Contadores de las pestañas y entrenadores (para el detalle y las reasignaciones).
  useEffect(() => {
    let stale = false;
    void Promise.all(
      TABS.map(async ({ id }) => {
        const role = id === 'ALL' ? '' : `role=${id}&`;
        const page = await api<UserPage>(`/admin/users?${role}pageSize=1`);
        return [id, page.total] as const;
      }),
    )
      .then((entries) => {
        if (!stale) setCounts(Object.fromEntries(entries));
      })
      .catch(() => {});
    api<UserPage>('/admin/users?role=TRAINER&pageSize=100')
      .then((page) => {
        if (!stale) setTrainers(page.items);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [version]);

  const loading = result?.key !== key;
  // Mientras se recarga se muestra lo anterior, para que la tabla no parpadee.
  const data = result && 'data' in result ? result.data : null;
  const error = !loading && result && 'error' in result ? result.error : null;
  const selected = panel.user;
  const activeTrainers = trainers.filter((t) => t.status === 'ACTIVE');

  function open(user: AdminUser | null) {
    showUser(user);
    setNotice(null);
    setDrawerOpen(true);
  }

  function saved(user: AdminUser, created: boolean) {
    setVersion((v) => v + 1);
    setNotice(
      created ? `Cuenta creada para ${user.fullName}.` : `Cambios de ${user.fullName} guardados.`,
    );
    if (!created) showUser(user);
  }

  async function actionDone(done: UserAction, message: string) {
    setAction(null);
    setNotice(message);
    setVersion((v) => v + 1);
    if (done.kind === 'delete') {
      showUser(null);
      setDrawerOpen(false);
    } else if (done.kind !== 'qr') {
      try {
        showUser(await api<AdminUser>(`/admin/users/${done.user.id}`));
      } catch {
        showUser(null);
      }
    }
  }

  const form = (
    <UserForm
      key={panel.formKey}
      user={selected}
      isSelf={selected?.id === me?.id}
      onSaved={saved}
      onChangeRole={(role) => selected && setAction({ kind: 'role', user: selected, role })}
      onToggleStatus={() => selected && setAction({ kind: 'status', user: selected })}
      onDelete={() => selected && setAction({ kind: 'delete', user: selected })}
    />
  );

  const qrCard = selected?.role === 'MEMBER' && (
    <Card padding="lg" className="flex flex-col gap-2.5">
      <p className="font-mono text-[10px] font-medium text-accent-text uppercase">
        Acción rápida · socio
      </p>
      <h2 className="font-display text-base font-medium text-text">
        Seguridad de acceso QR en recepción
      </h2>
      <p className="text-xs leading-[17px] text-text-muted">
        Revoca los códigos de {selected.fullName} ante robo o extravío del dispositivo.
      </p>
      <Button
        variant="outline"
        onClick={() => setAction({ kind: 'qr', user: selected })}
        leftIcon={<RefreshCw aria-hidden="true" className="size-4" />}
      >
        Forzar rotación de token QR
      </Button>
    </Card>
  );

  return (
    <section className="flex min-h-dvh w-full flex-col gap-5 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      {/* El margen derecho deja lugar al botón de avisos, fijo arriba a la derecha. */}
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Gestión de usuarios y roles
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Administrá altas, perfiles de entrenadores, cambios de rol y estados de cuenta.
          </p>
        </div>
        <Button variant="secondary" onClick={() => open(null)}>
          + Nuevo usuario
        </Button>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card padding="lg" className="flex flex-col gap-3.5">
            <Input
              label="Buscar usuario"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, apellido o email…"
            />
            <Tabs
              ariaLabel="Tipos de usuario"
              items={TABS.map((t) => ({ ...t, count: counts[t.id] }))}
              value={tab}
              onChange={(next) => {
                setTab(next);
                setQuery((q) => ({ ...q, page: 1 }));
              }}
            />

            {error ? (
              <Alert variant="danger">{error}</Alert>
            ) : !data ? (
              <p className="py-10 text-center text-sm text-text-muted">Cargando usuarios…</p>
            ) : data.items.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-muted">
                No hay usuarios que coincidan.
              </p>
            ) : (
              <div aria-busy={loading}>
                <div
                  className={cn(
                    'hidden border-b border-border py-3 text-[11px] text-text-muted uppercase',
                    COLUMNS,
                  )}
                >
                  <span>Usuario</span>
                  <span>Rol</span>
                  <span>Estado</span>
                  <span>Detalle</span>
                  <span>Acción</span>
                </div>
                <ul aria-label="Usuarios">
                  {data.items.map((u) => {
                    const editing = selected?.id === u.id;
                    return (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => open(u)}
                          aria-current={editing || undefined}
                          className={cn(
                            'flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-[8px] border px-2.5 py-3.5 text-left text-[13px] text-text focus-visible:outline-2 focus-visible:outline-accent',
                            COLUMNS,
                            editing
                              ? 'border-accent/70 bg-accent-soft'
                              : 'border-transparent border-b-border hover:bg-surface-muted',
                          )}
                        >
                          <span className="w-full min-w-0 md:w-auto">
                            <span className="block truncate font-medium">{u.fullName}</span>
                            <span className="block truncate text-text-secondary">{u.email}</span>
                          </span>
                          <span className="font-mono">{u.role}</span>
                          <span className={cn(u.status === 'INACTIVE' && 'text-danger-text')}>
                            {statusLabel(u)}
                          </span>
                          <span>
                            {detailLines(u, trainers).map((line) => (
                              <span key={line} className="mr-2 truncate md:mr-0 md:block">
                                {line}
                              </span>
                            ))}
                          </span>
                          <span
                            className={cn(
                              'hidden md:inline',
                              editing && 'font-medium text-accent-text',
                            )}
                          >
                            {editing ? '● Editando' : 'Editar'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {data && data.total > PAGE_SIZE && (
              <Pagination
                page={query.page}
                totalPages={Math.ceil(data.total / PAGE_SIZE)}
                totalItems={data.total}
                pageSize={PAGE_SIZE}
                onPageChange={(page) => setQuery((q) => ({ ...q, page }))}
              />
            )}
          </Card>
          {wide && qrCard}
        </div>

        {wide && (
          <aside aria-label="Alta y edición de usuario">
            <Card padding="lg">{form}</Card>
          </aside>
        )}
      </div>

      {!wide && (
        <Drawer open={drawerOpen} onClose={closeDrawer} title="Usuario" size="md">
          <div className="flex flex-col gap-4">
            {notice && <Alert variant="success">{notice}</Alert>}
            {form}
            {qrCard}
          </div>
        </Drawer>
      )}

      {action && (
        <ConfirmUserAction
          action={action}
          trainers={activeTrainers}
          onClose={closeAction}
          onDone={(message) => void actionDone(action, message)}
        />
      )}
    </section>
  );
}
