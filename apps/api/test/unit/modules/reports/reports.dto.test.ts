import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ReportParamsDto,
  ReportQueryDto,
  reportFileName,
} from '../../../../src/modules/reports/reports.dto.js';

const NOW = new Date('2026-12-09T15:00:00.000Z');

describe('ReportParamsDto', () => {
  it.each([
    ['ingresos.xlsx', 'ingresos'],
    ['INGRESOS.XLSX', 'ingresos'],
    ['income.xlsx', 'ingresos'],
    ['estado-pagos.xlsx', 'estado-pagos'],
    ['estado-de-pagos.xlsx', 'estado-pagos'],
    ['payments-status.xlsx', 'estado-pagos'],
    ['nomina.xlsx', 'nomina'],
    ['nómina.xlsx', 'nomina'],
    ['payroll.xlsx', 'nomina'],
    ['accesos.xlsx', 'accesos'],
    ['access.xlsx', 'accesos'],
    ['access-logs.xlsx', 'accesos'],
    ['dashboard.xlsx', 'dashboard'],
  ] as const)('resuelve %s como %s', (file, expected) => {
    const dto = ReportParamsDto.fromParams({ file });
    expect(dto.type).toBe(expected);
  });

  it('rechaza rutas sin extensión .xlsx con 400', () => {
    expect(() => ReportParamsDto.fromParams({ file: 'ingresos' })).toThrow(HttpError);
    try {
      ReportParamsDto.fromParams({ file: 'ingresos.csv' });
    } catch (err) {
      expect((err as HttpError).status).toBe(400);
    }
  });

  it('rechaza un tipo de reporte inexistente con 400', () => {
    try {
      ReportParamsDto.fromParams({ file: 'inventado.xlsx' });
      expect.fail('debería fallar');
    } catch (err) {
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details?.[0]).toContain('ingresos');
    }
  });
});

describe('reportFileName', () => {
  it('genera un nombre descriptivo con tipo y rango de fechas', () => {
    const query = ReportQueryDto.fromQuery({ from: '2026-12-01', to: '2026-12-31' }, NOW);
    expect(reportFileName('estado-pagos', query)).toBe(
      'reporte-estado-pagos-2026-12-01-a-2026-12-31.xlsx',
    );
  });
});
