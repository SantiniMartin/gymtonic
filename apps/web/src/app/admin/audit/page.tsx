'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AuditDetail } from '@/components/admin/AuditDetail';
import { Alert, Button, Card, cn, Drawer, Input, Pagination, Select } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import {
  actionLabel,
  AUDIT_PAGE_SIZE,
  dateTime,
  MODULES,
  subject,
  userIds,
  type AuditPage,
} from '@/lib/audit-format';
import { useIsWide } from '@/lib/use-wide';
import type { AdminUser, UserPage } from '@/lib/users';

type Result = { key: string } & ({ data: AuditPage } | { error: string });

const COLUMNS =
  'md:grid md:grid-cols-[140px_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.6fr)] md:gap-3';

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Fecha del filtro en hora local, como instante ISO para el API. */
const dayLimit = (date: string, end: boolean) =>
  new Date(`${date}T${end ? '23:59:59.999' : '00:00:00.000'}`).toISOString();

/** Auditoría administrativa (Figma 19). Los filtros viven en la URL. */
function AuditLogView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const wide = useIsWide();

  const entity = params.get('entity') ?? '';
  const actorId = params.get('actorId') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [result, setResult] = useState<Result | null>(null);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  /** Nombres ya buscados; null si el usuario no existe. */
  const [names, setNames] = useState<Record<string, string | null>>({});
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), [setDrawerOpen]);

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    // Cualquier cambio de filtro vuelve a la primera página.
    next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const text = next.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  }

  const invalidRange = from !== '' && to !== '' && from > to;
  const query = new URLSearchParams({ page: String(page), pageSize: String(AUDIT_PAGE_SIZE) });
  if (entity) query.set('entity', entity);
  if (actorId) query.set('actorId', actorId);
  if (from) query.set('from', dayLimit(from, false));
  if (to) query.set('to', dayLimit(to, true));
  const key = query.toString();

  useEffect(() => {
    if (invalidRange) return;
    let stale = false;
    api<AuditPage>(`/admin/audit-logs?${key}`)
      .then((data) => {
        if (!stale) setResult({ key, data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ key, error: describeApiError(err, 'No se pudo cargar la auditoría.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [key, invalidRange]);

  useEffect(() => {
    let stale = false;
    api<UserPage>('/admin/users?role=ADMIN&pageSize=100')
      .then((data) => {
        if (!stale) setAdmins(data.items);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  const loaded = result?.key === key ? result : null;
  const data = loaded && 'data' in loaded ? loaded.data : null;

  // La auditoría guarda ids: se busca el nombre de los que aparecen en la página.
  const missing = [...new Set((data?.items ?? []).flatMap(userIds))]
    .filter((id) => !(id in names) && !admins.some((a) => a.id === id))
    .join(',');

  useEffect(() => {
    if (!missing) return;
    let stale = false;
    void Promise.all(
      missing.split(',').map(async (id) => {
        const user = await api<AdminUser>(`/admin/users/${id}`).catch(() => null);
        return [id, user?.fullName ?? null] as const;
      }),
    ).then((entries) => {
      if (!stale) setNames((known) => ({ ...known, ...Object.fromEntries(entries) }));
    });
    return () => {
      stale = true;
    };
  }, [missing]);

  const nameOf = (id: string) => admins.find((a) => a.id === id)?.fullName ?? names[id] ?? null;
  const actorName = (id: string | null) => (id ? (nameOf(id) ?? '…') : 'Sistema');

  const needle = normalize(search.trim());
  const rows = (data?.items ?? []).filter(
    (log) =>
      !needle ||
      normalize(
        `${actionLabel(log.action)} ${subject(log, nameOf)} ${actorName(log.actorId)}`,
      ).includes(needle),
  );
  const selected = rows.find((log) => log.id === selectedId) ?? (wide ? rows[0] : undefined);
  const filtered = Boolean(entity || actorId || from || to);

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="pr-12 md:pr-32">
        <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
          Auditoría administrativa
        </h1>
        <p className="mt-1.5 text-sm text-text-muted">
          Registro inmutable de altas, cambios de rol, cobros manuales, reintegros y precios.
        </p>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <Card padding="lg" className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Módulo"
              value={entity}
              onChange={(e) => filter({ entity: e.target.value })}
              options={[
                { value: '', label: 'Todos' },
                ...Object.entries(MODULES).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Select
              label="Responsable"
              value={actorId}
              onChange={(e) => filter({ actorId: e.target.value })}
              options={[
                { value: '', label: 'Todos' },
                ...admins.map((a) => ({ value: a.id, label: a.fullName })),
              ]}
            />
            <Input
              label="Desde"
              type="date"
              mono
              value={from}
              onChange={(e) => filter({ from: e.target.value })}
            />
            <Input
              label="Hasta"
              type="date"
              mono
              value={to}
              onChange={(e) => filter({ to: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <div className="min-w-0 flex-1">
              <Input
                aria-label="Buscar en esta página"
                type="search"
                placeholder="Buscar en esta página por nombre, monto o movimiento…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {filtered && (
              <Button variant="outline" onClick={() => router.replace(pathname, { scroll: false })}>
                Quitar filtros
              </Button>
            )}
          </div>

          {invalidRange ? (
            <Alert variant="warning">La fecha “Desde” no puede ser posterior a “Hasta”.</Alert>
          ) : loaded && 'error' in loaded ? (
            <Alert variant="danger">{loaded.error}</Alert>
          ) : !data ? (
            <p className="py-10 text-center text-sm text-text-muted">Cargando movimientos…</p>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-muted">
              {needle || filtered || page > 1
                ? 'No hay movimientos con esos criterios.'
                : 'Todavía no hay movimientos registrados.'}
            </p>
          ) : (
            <div>
              <div
                aria-hidden="true"
                className={cn('hidden px-3 pb-2 text-[11px] text-text-muted uppercase', COLUMNS)}
              >
                <span>Fecha / hora</span>
                <span>Responsable</span>
                <span>Movimiento</span>
                <span>Registro afectado</span>
              </div>
              <ul aria-label="Movimientos" className="flex flex-col gap-1.5">
                {rows.map((log) => (
                  <li key={log.id}>
                    <button
                      type="button"
                      aria-pressed={log.id === selected?.id}
                      onClick={() => {
                        setSelectedId(log.id);
                        setDrawerOpen(true);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer flex-col gap-1 rounded-[10px] border px-3 py-3 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-accent md:items-center',
                        COLUMNS,
                        log.id === selected?.id
                          ? 'border-accent bg-surface-muted'
                          : 'border-border hover:border-border-strong',
                      )}
                    >
                      <span className="font-mono text-xs text-text-muted">
                        {dateTime(log.createdAt)}
                      </span>
                      <span className="truncate text-text">{actorName(log.actorId)}</span>
                      <span className="font-medium text-text">{actionLabel(log.action)}</span>
                      <span className="text-text-muted">{subject(log, nameOf)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data && data.total > 0 && (
            <Pagination
              page={page}
              pageSize={AUDIT_PAGE_SIZE}
              totalItems={data.total}
              totalPages={Math.ceil(data.total / AUDIT_PAGE_SIZE)}
              onPageChange={(next) => filter({ page: next > 1 ? String(next) : '' })}
            />
          )}
        </Card>

        {wide && (
          <Card padding="lg">
            {selected ? (
              <AuditDetail log={selected} nameOf={nameOf} />
            ) : (
              <p className="py-10 text-center text-sm text-text-muted">
                Elegí un movimiento para ver su detalle.
              </p>
            )}
          </Card>
        )}
      </div>

      {!wide && selected && (
        <Drawer open={drawerOpen} onClose={closeDrawer} title="Detalle del movimiento">
          <AuditDetail log={selected} nameOf={nameOf} />
        </Drawer>
      )}
    </section>
  );
}

export default function AdminAuditPage() {
  return (
    <Suspense fallback={null}>
      <AuditLogView />
    </Suspense>
  );
}
