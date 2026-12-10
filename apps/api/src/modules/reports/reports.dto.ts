import { HttpError } from '../../lib/http-error.js';
import { DashboardQueryDto } from '../dashboard/dashboard.dto.js';

export const REPORT_TYPES = ['ingresos', 'estado-pagos', 'nomina', 'accesos', 'dashboard'] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

const REPORT_TYPE_ALIASES: Record<string, ReportType> = {
  ingresos: 'ingresos',
  income: 'ingresos',
  'estado-pagos': 'estado-pagos',
  'estado-de-pagos': 'estado-pagos',
  estado_pagos: 'estado-pagos',
  'payments-status': 'estado-pagos',
  nomina: 'nomina',
  payroll: 'nomina',
  accesos: 'accesos',
  access: 'accesos',
  'access-logs': 'accesos',
  dashboard: 'dashboard',
};

function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Parámetro de ruta de `GET /api/admin/reports/:type.xlsx`.
 * Acepta los 5 tipos canónicos en español (`ingresos`, `estado-pagos`, `nomina`, `accesos`, `dashboard`)
 * y variantes habituales con tilde o en inglés.
 */
export class ReportParamsDto {
  constructor(public readonly type: ReportType) {}

  static fromParams(params: Record<string, unknown>): ReportParamsDto {
    const rawFile = typeof params.file === 'string' ? params.file.trim() : '';
    const rawType = typeof params.type === 'string' ? params.type.trim() : '';

    let candidate = '';
    if (rawFile) {
      if (!rawFile.toLowerCase().endsWith('.xlsx')) {
        throw HttpError.validation(['type: el archivo solicitado debe tener extensión .xlsx']);
      }
      candidate = rawFile.slice(0, -'.xlsx'.length);
    } else if (rawType) {
      candidate = rawType.toLowerCase().endsWith('.xlsx')
        ? rawType.slice(0, -'.xlsx'.length)
        : rawType;
    }

    const normalized = normalizeSlug(candidate);
    const resolved = REPORT_TYPE_ALIASES[normalized];
    if (!resolved) {
      throw HttpError.validation([`type: debe ser uno de ${REPORT_TYPES.join(', ')}`]);
    }

    return new ReportParamsDto(resolved);
  }
}

/** Reutiliza la misma validación y zona horaria (UTC-3 Argentina) del dashboard (#29). */
export { DashboardQueryDto as ReportQueryDto };

/** Nombre de archivo descargable, p. ej. `reporte-ingresos-2026-12-01-a-2026-12-31.xlsx`. */
export function reportFileName(type: ReportType, query: DashboardQueryDto): string {
  return `reporte-${type}-${query.from}-a-${query.to}.xlsx`;
}
