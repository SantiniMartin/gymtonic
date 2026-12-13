'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AccessResultCard, type Outcome } from '@/components/admin/AccessResultCard';
import { QrCameraScanner } from '@/components/admin/QrCameraScanner';
import { Alert, Badge, Button, Card, Input, Tabs } from '@/components/ui';
import { api, describeApiError } from '@/lib/api';
import {
  debtDetail,
  logsPath,
  RESULT_BADGE,
  RESULT_LABELS,
  timeOf,
  type AccessLog,
  type AccessResult,
  type ScanResult,
} from '@/lib/access';
import type { MemberAccount } from '@/lib/front-desk';
import { localDateKey } from '@/lib/home';

const RESULTS: AccessResult[] = ['ALLOWED', 'WARNED', 'DENIED'];
type Filter = 'ALL' | AccessResult;

type Logs = { key: string } & ({ items: AccessLog[] } | { error: string });

/** Control de acceso: kiosco de recepción (Figma 18, 24 y 25). */
export default function AdminAccessPage() {
  const [token, setToken] = useState('');
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [filter, setFilter] = useState<Filter>('ALL');
  const [version, setVersion] = useState(0);
  const [logs, setLogs] = useState<Logs | null>(null);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const validate = useCallback(async (raw: string) => {
    const value = raw.trim();
    // Una lectura a la vez: la cámara puede disparar varias seguidas.
    if (!value || busy.current) return;
    busy.current = true;
    setOutcome({ kind: 'loading' });
    try {
      const scan = await api<ScanResult>('/access/scan', {
        method: 'POST',
        json: { token: value },
      });
      let debt = null;
      if (scan.result !== 'ALLOWED' && scan.unpaidInvoices > 0) {
        // El detalle de la deuda es un extra: si falla, queda el motivo del escaneo.
        debt = await api<MemberAccount>(`/admin/members/${scan.member.id}/account`)
          .then((account) => debtDetail(account.invoices, localDateKey(new Date())))
          .catch(() => null);
      }
      setOutcome({ kind: 'scan', scan, debt });
      setVersion((v) => v + 1);
    } catch (err) {
      setOutcome({ kind: 'error', message: describeApiError(err, 'No se pudo validar el QR.') });
    } finally {
      busy.current = false;
    }
  }, []);

  const key = `${filter}#${version}`;
  useEffect(() => {
    let stale = false;
    const today = localDateKey(new Date());
    api<{ items: AccessLog[] }>(logsPath(today, filter === 'ALL' ? '' : filter))
      .then(({ items }) => {
        if (!stale) {
          setLogs({
            key,
            items: items.filter((l) => localDateKey(new Date(l.scannedAt)) === today),
          });
        }
      })
      .catch((err: unknown) => {
        if (!stale) {
          setLogs({ key, error: describeApiError(err, 'No se pudieron cargar los ingresos.') });
        }
      });
    return () => {
      stale = true;
    };
  }, [filter, key]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void validate(token);
    // Queda listo para la próxima lectura de una lectora USB.
    setToken('');
    input.current?.focus();
  }

  const current = outcome.kind === 'scan' ? outcome.scan.result : null;

  return (
    <section className="flex min-h-dvh w-full flex-col gap-6 px-4 py-6 md:px-8 lg:px-10 lg:py-9">
      <header className="flex flex-wrap items-center justify-between gap-4 pr-12 md:pr-32">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-medium tracking-[-0.02em] text-text lg:text-4xl">
            Control de acceso · Recepción QR
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            Escaneo por cámara web o lectora USB · Reglas de morosidad en tiempo real.
          </p>
        </div>
        <div aria-hidden="true" className="flex flex-wrap gap-2.5">
          {RESULTS.map((result) => (
            <Badge key={result} variant={current === result ? RESULT_BADGE[result] : 'neutral'}>
              {RESULT_LABELS[result]}
            </Badge>
          ))}
        </div>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card padding="lg" className="flex flex-col gap-4">
          <QrCameraScanner onScan={(value) => void validate(value)} />
          <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input
              ref={input}
              label="Token del QR"
              mono
              autoFocus
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Pegá el token o escaneá con la lectora"
            />
            <Button type="submit" size="lg" className="shrink-0" disabled={!token.trim()}>
              Validar token
            </Button>
          </form>
        </Card>

        <AccessResultCard outcome={outcome} />
      </div>

      <Card padding="lg" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-medium text-text">
            Últimos ingresos registrados hoy
          </h2>
          <Tabs
            ariaLabel="Filtrar por resultado"
            items={[
              { id: 'ALL', label: 'Todos' },
              ...RESULTS.map((id) => ({ id, label: RESULT_LABELS[id] })),
            ]}
            value={filter}
            onChange={setFilter}
          />
        </div>

        {!logs ? (
          <p className="py-8 text-center text-sm text-text-muted">Cargando ingresos…</p>
        ) : 'error' in logs ? (
          <Alert variant="danger">{logs.error}</Alert>
        ) : logs.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">
            No hay ingresos registrados hoy{filter === 'ALL' ? '' : ' con ese resultado'}.
          </p>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] text-text-muted uppercase">
              <tr className="border-b border-border">
                <th className="py-3 pr-3 font-normal">Hora</th>
                <th className="py-3 pr-3 font-normal">Socio</th>
                <th className="py-3 pr-3 font-normal">Resultado</th>
                <th className="hidden py-3 font-normal sm:table-cell">Motivo / detalle</th>
              </tr>
            </thead>
            <tbody>
              {logs.items.slice(0, 15).map((log) => (
                <tr key={log.id} className="border-b border-border">
                  <td className="py-3 pr-3 font-mono text-text">{timeOf(log.scannedAt)}</td>
                  <td className="py-3 pr-3 font-medium text-text">
                    {log.member.firstName} {log.member.lastName}
                  </td>
                  <td className="py-3 pr-3">
                    <Badge size="sm" mono dot variant={RESULT_BADGE[log.result]}>
                      {log.result}
                    </Badge>
                  </td>
                  <td className="hidden py-3 text-text-muted sm:table-cell">{log.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  );
}
