'use client';

import { useState } from 'react';
import { Alert, Button, Select } from '@/components/ui';
import { fetchReport, type ReportType } from '@/lib/dashboard';
import { saveBlob } from '@/lib/download';
import { userErrorMessage } from '@/lib/users';

const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: 'dashboard', label: 'Resumen general' },
  { value: 'ingresos', label: 'Ingresos' },
  { value: 'estado-pagos', label: 'Estado de pagos' },
  { value: 'nomina', label: 'Nómina' },
  { value: 'accesos', label: 'Accesos' },
];

const two = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** Primer día del mes en curso y hoy. */
function defaultRange() {
  const today = new Date();
  return { from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), to: isoDate(today) };
}

const dateInput =
  'h-11 rounded-lg border border-border-strong bg-field px-3 font-mono text-sm text-text outline-none focus:border-accent';

/** Selector de tipo y rango, y descarga del reporte en Excel. */
export function ExportReport() {
  const [type, setType] = useState<ReportType>('dashboard');
  const [range, setRange] = useState(defaultRange);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (!range.from || !range.to || range.to < range.from) {
      setError('Elegí un rango de fechas válido: "hasta" no puede ser anterior a "desde".');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { blob, filename } = await fetchReport(type, range.from, range.to);
      saveBlob(blob, filename ?? `reporte-${type}-${range.from}-a-${range.to}.xlsx`);
    } catch (err) {
      setError(userErrorMessage(err, 'No se pudo descargar el reporte.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="w-48">
          <Select
            aria-label="Tipo de reporte"
            mono
            value={type}
            onChange={(e) => setType(e.target.value as ReportType)}
            options={REPORT_OPTIONS}
          />
        </div>
        <input
          type="date"
          aria-label="Desde"
          className={dateInput}
          value={range.from}
          onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
        />
        <input
          type="date"
          aria-label="Hasta"
          className={dateInput}
          value={range.to}
          onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
        />
        <Button loading={busy} onClick={() => void download()}>
          Exportar reporte (.xlsx)
        </Button>
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
    </div>
  );
}
