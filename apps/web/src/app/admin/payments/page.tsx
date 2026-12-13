'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AccountPanel } from '@/components/admin/AccountPanel';
import { PriceModal } from '@/components/admin/PriceModal';
import { Alert, Button, Card, cn, Drawer, Input, Modal, Pagination, Tabs } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import { periodLabel } from '@/lib/billing';
import {
  formatDate,
  money,
  PAGE_SIZE,
  STATUS_LABELS,
  statusPath,
  type BillingJobResult,
  type MemberStatusItem,
  type PaymentStatusFilter,
  type Price,
  type StatusPage,
} from '@/lib/front-desk';
import { useIsWide } from '@/lib/use-wide';

const SEARCH_DEBOUNCE_MS = 350;

type Tab = 'ALL' | PaymentStatusFilter;
const TABS: { id: Tab; label: string }[] = [
  { id: 'ALL', label: 'Todos' },
  { id: 'UP_TO_DATE', label: 'Al día' },
  { id: 'DUE_SOON', label: 'Vence ≤5 d' },
  { id: 'DEBT_ONE', label: 'Adeuda 1' },
  { id: 'DEBT_TWO_OR_MORE', label: 'Bloqueados 2+' },
];

const COLUMNS =
  'md:grid md:grid-cols-[minmax(0,1.5fr)_110px_minmax(0,1fr)_100px_90px] md:items-center md:gap-2';

function quotaLines(item: MemberStatusItem): string[] {
  const lines: string[] = [];
  if (item.overdueInvoicesCount > 0) {
    lines.push(
      `${item.overdueInvoicesCount} ${item.overdueInvoicesCount === 1 ? 'vencida' : 'vencidas'}`,
    );
  }
  if (item.nextDueDate) lines.push(`Vence ${formatDate(item.nextDueDate).slice(0, 5)}`);
  return lines.length > 0 ? lines : ['—'];
}

type ListResult = { key: string } & ({ data: StatusPage } | { error: string });

/** Pagos, cuotas y mesa de entrada (Figma 16 y 27). */
function PaymentsDesk() {
  const wide = useIsWide();
  // Recepción deriva acá con el socio a cobrar.
  const requested = useSearchParams().get('memberId');

  const [tab, setTab] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState({ search: '', page: 1 });
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [counts, setCounts] = useState<Partial<Record<Tab, number>>>({});
  const [price, setPrice] = useState<Price | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(requested);
  const [drawerOpen, setDrawerOpen] = useState(requested !== null);
  const [modal, setModal] = useState<'price' | 'job' | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Estables: Drawer y Modal restauran el scroll de la página según cuándo cambia `onClose`.
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const closeModal = useCallback(() => setModal(null), []);

  useEffect(() => {
    const value = search.trim();
    const timer = setTimeout(() => {
      setQuery((q) => (q.search === value ? q : { search: value, page: 1 }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const path = statusPath({ status: tab === 'ALL' ? '' : tab, ...query });
  const key = `${path}#${version}`;

  useEffect(() => {
    let stale = false;
    api<StatusPage>(path)
      .then((data) => {
        if (!stale) setResult({ key, data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({ key, error: describeApiError(err, 'No se pudo cargar las cuentas.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [path, key]);

  // Contadores de las pestañas y precio vigente.
  useEffect(() => {
    let stale = false;
    void Promise.all(
      TABS.map(async ({ id }) => {
        const page = await api<StatusPage>(
          statusPath({ status: id === 'ALL' ? '' : id, search: '', page: 1, pageSize: 1 }),
        );
        return [id, page.total] as const;
      }),
    )
      .then((entries) => {
        if (!stale) setCounts(Object.fromEntries(entries));
      })
      .catch(() => {});
    api<Price>('/prices/current')
      .then((current) => {
        if (!stale) setPrice(current);
      })
      // Sin tarifa vigente el API responde 404.
      .catch(() => {
        if (!stale) setPrice(null);
      });
    return () => {
      stale = true;
    };
  }, [version]);

  const data = result && 'data' in result ? result.data : null;
  const error = result?.key === key && 'error' in result ? result.error : null;

  function changed(message: string) {
    setNotice(message);
    setActionError(null);
    setVersion((v) => v + 1);
  }

  function open(memberId: string) {
    setSelectedId(memberId);
    setNotice(null);
    setDrawerOpen(true);
  }

  async function runJob() {
    setRunning(true);
    setActionError(null);
    try {
      const job = await api<BillingJobResult>('/admin/billing/jobs/run', {
        method: 'POST',
        json: {},
      });
      changed(
        `Cuotas de ${periodLabel(job.period)}: ${job.createdCount} generadas, ${job.skippedCount} ya existían y ${job.markedOverdueCount} pasaron a vencidas.`,
      );
    } catch (err) {
      setActionError(describeApiError(err, 'No se pudieron generar las cuotas.'));
    } finally {
      setRunning(false);
      setModal(null);
    }
  }

  const panel = selectedId ? (
    <AccountPanel key={selectedId} memberId={selectedId} version={version} onChanged={changed} />
  ) : (
    <p className="py-10 text-center text-sm text-text-muted">
      Elegí una cuenta para consultar sus cuotas o registrar un cobro.
    </p>
  );

  return (
    <section className="flex min-h-dvh w-full flex-col gap-5 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      {/* El margen derecho deja lugar al botón de avisos, fijo arriba a la derecha. */}
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Pagos, cuotas y mesa de entrada
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Control de estado de pago, registro manual en recepción y actualización de tarifa
            mensual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" className="font-mono" onClick={() => setModal('price')}>
            {price ? `Precio vigente: ${money(price.amount)} · Cambiar` : 'Cargar tarifa'}
          </Button>
          <Button variant="outline" onClick={() => setModal('job')}>
            Generar cuotas del mes
          </Button>
        </div>
      </header>

      {notice && <Alert variant="success">{notice}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      <Tabs
        ariaLabel="Estados de cuenta"
        items={TABS.map((t) => ({ ...t, count: counts[t.id] }))}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setQuery((q) => ({ ...q, page: 1 }));
        }}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_460px]">
        <Card padding="lg" className="flex min-w-0 flex-col gap-3.5">
          <div>
            <h2 className="font-display text-xl font-medium text-text">
              Estado de cuenta de socios
            </h2>
            <p className="mt-1 text-[13px] text-text-muted">
              Elegí una cuenta para consultar cuotas o registrar un cobro.
            </p>
          </div>
          <Input
            aria-label="Buscar socio"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, apellido o email…"
          />

          {error ? (
            <Alert variant="danger">{error}</Alert>
          ) : !data ? (
            <p className="py-10 text-center text-sm text-text-muted">Cargando cuentas…</p>
          ) : data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-muted">
              No hay socios que coincidan.
            </p>
          ) : (
            <div>
              <div
                className={cn(
                  'hidden border-b border-border py-3 text-[10px] text-text-muted uppercase',
                  COLUMNS,
                )}
              >
                <span>Socio</span>
                <span>Estado de acceso</span>
                <span>Cuotas</span>
                <span>Deuda</span>
                <span>Acción</span>
              </div>
              <ul aria-label="Cuentas de socios">
                {data.items.map((item) => {
                  const state = STATUS_LABELS[item.status];
                  const debtor = item.overdueInvoicesCount > 0;
                  return (
                    <li
                      key={item.memberId}
                      className={cn(
                        'flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-2 py-4',
                        COLUMNS,
                        item.memberId === selectedId && 'rounded-[8px] bg-surface-muted',
                      )}
                    >
                      <span className="w-full min-w-0 md:w-auto">
                        <span className="block truncate text-sm font-medium text-text">
                          {item.firstName} {item.lastName}
                        </span>
                        <span className="block truncate text-[11px] text-text-muted">
                          {item.email}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'text-xs',
                          item.status === 'DEBT_TWO_OR_MORE'
                            ? 'text-danger-text'
                            : item.status === 'UP_TO_DATE'
                              ? 'text-text-muted'
                              : 'text-warning-text',
                        )}
                      >
                        <span className="block">{state.label}</span>
                        <span className="block font-mono text-[10px]">{state.access}</span>
                      </span>
                      <span className="font-mono text-[11px] text-text-muted">
                        {quotaLines(item).map((line) => (
                          <span key={line} className="block">
                            {line}
                          </span>
                        ))}
                      </span>
                      <span className="font-mono text-[13px] text-text">{money(item.balance)}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => open(item.memberId)}
                        aria-label={`${debtor ? 'Cobrar a' : 'Ver cuenta de'} ${item.firstName} ${item.lastName}`}
                        className="ml-auto md:ml-0"
                      >
                        {debtor ? 'Cobrar' : 'Ver cuenta'}
                      </Button>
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

        {wide && (
          <aside aria-label="Cuenta corriente">
            <Card padding="lg">{panel}</Card>
          </aside>
        )}
      </div>

      {!wide && (
        <Drawer open={drawerOpen} onClose={closeDrawer} title="Cuenta del socio" size="md">
          <div className="flex flex-col gap-4">
            {notice && <Alert variant="success">{notice}</Alert>}
            {panel}
          </div>
        </Drawer>
      )}

      {modal === 'price' && (
        <PriceModal
          current={price}
          onClose={closeModal}
          onSaved={(saved) => {
            setModal(null);
            changed(
              `Nueva tarifa de ${money(saved.amount)} desde el ${formatDate(saved.validFrom)}.`,
            );
          }}
        />
      )}

      <Modal
        open={modal === 'job'}
        onClose={closeModal}
        title="Generar cuotas del mes"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeModal}>
              Cancelar
            </Button>
            <Button onClick={() => void runJob()} loading={running}>
              Generar cuotas
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">
          Crea la cuota del mes actual para los socios que todavía no la tienen y marca como
          vencidas las atrasadas. Las que ya existen no se duplican.
        </p>
      </Modal>
    </section>
  );
}

export default function AdminPaymentsPage() {
  return (
    <Suspense fallback={null}>
      <PaymentsDesk />
    </Suspense>
  );
}
