import type { Writable } from 'node:stream';
import ExcelJS from 'exceljs';

/** Argentina opera todo el año en UTC-3 (sin horario de verano). */
const AR_OFFSET_MS = 3 * 60 * 60 * 1000;

export const EXCEL_FORMATS = {
  CURRENCY: '$#,##0.00;-$#,##0.00;$0.00',
  INTEGER: '#,##0',
  DECIMAL: '#,##0.00',
  DATE: 'dd/mm/yyyy',
  DATETIME: 'dd/mm/yyyy hh:mm',
} as const;

export type ColumnFormat = keyof typeof EXCEL_FORMATS | 'TEXT';

export interface SheetColumnSpec {
  header: string;
  key: string;
  format?: ColumnFormat;
  minWidth?: number;
  maxWidth?: number;
}

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF14181D' },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'double', color: { argb: 'FF1F2937' } },
  bottom: { style: 'medium', color: { argb: 'FF1F2937' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};

/**
 * Desplaza un instante UTC a UTC-3 para que Excel y LibreOffice (que leen las
 * componentes UTC del objeto Date al serializar la celda) muestren la hora local de Argentina.
 */
export function toArgentinaExcelDate(utcInstant: Date): Date {
  return new Date(utcInstant.getTime() - AR_OFFSET_MS);
}

/** Convierte "YYYY-MM-DD" o un `@db.Date` UTC en un Date exacto a medianoche UTC sin deriva horaria. */
export function toDateOnlyExcelDate(value: string | Date): Date {
  const iso = typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function formatDateLabel(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-');
  return `${d}/${m}/${y}`;
}

/** Crea el `WorkbookWriter` en modo streaming con soporte completo de estilos y cadenas compartidas. */
export function createStreamingWorkbook(out: Writable): ExcelJS.stream.xlsx.WorkbookWriter {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: out,
    useStyles: true,
    useSharedStrings: true,
  });
  wb.creator = 'Gym Tonic API';
  wb.created = new Date();
  return wb;
}

/** Estima el ancho visual de un valor según su formato para ajustar el ancho de columna antes de volcar filas. */
function estimateDisplayLength(value: unknown, format: ColumnFormat = 'TEXT'): number {
  if (value === null || value === undefined) return 1;
  if (value instanceof Date) {
    return format === 'DATETIME' ? 18 : 12;
  }
  if (typeof value === 'number') {
    if (format === 'CURRENCY') {
      return `$${value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        .length;
    }
    if (format === 'DECIMAL') return value.toFixed(2).length + 2;
    return String(value).length + 2;
  }
  return String(value).length;
}

/**
 * Calcula los anchos óptimos de cada columna a partir de los encabezados y una muestra
 * inicial de filas (primer lote), garantizando que monedas y fechas nunca se trunquen con `###`.
 */
export function computeColumnWidths(
  specs: readonly SheetColumnSpec[],
  sampleRows: readonly (readonly unknown[])[],
): number[] {
  return specs.map((spec, colIdx) => {
    const min = spec.minWidth ?? 12;
    const max = spec.maxWidth ?? 46;
    let widest = spec.header.length + 4;

    for (const row of sampleRows) {
      const len = estimateDisplayLength(row[colIdx], spec.format ?? 'TEXT') + 3;
      if (len > widest) widest = len;
    }

    return Math.max(min, Math.min(max, widest));
  });
}

function applyCellFormat(cell: ExcelJS.Cell, format: ColumnFormat = 'TEXT'): void {
  if (format === 'TEXT') return;
  if (cell.value instanceof Date || typeof cell.value === 'number') {
    cell.numFmt = EXCEL_FORMATS[format];
  }
  if (format === 'CURRENCY' || format === 'INTEGER' || format === 'DECIMAL') {
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  } else if (format === 'DATE' || format === 'DATETIME') {
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }
}

/**
 * Inicializa una hoja en el `WorkbookWriter`: define anchos ajustados, congela el panel superior,
 * escribe el título del reporte, el rango consultado y la fila de encabezados en negrita.
 */
export function initReportSheet(params: {
  workbook: ExcelJS.stream.xlsx.WorkbookWriter;
  sheetName: string;
  title: string;
  range: { from: string; to: string };
  columns: readonly SheetColumnSpec[];
  sampleRows: readonly (readonly unknown[])[];
}): ExcelJS.Worksheet {
  const { workbook, sheetName, title, range, columns, sampleRows } = params;
  const widths = computeColumnWidths(columns, sampleRows);

  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  // Configura los anchos (<cols>) sin volcar todavía la fila de header automática de exceljs.
  sheet.columns = columns.map((col, idx) => ({
    key: col.key,
    width: widths[idx],
  }));

  // Fila 1: Título del reporte
  const titleRow = sheet.addRow([title]);
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  titleRow.height = 24;
  titleRow.commit();

  // Fila 2: Rango de fechas exportado
  const subtitleRow = sheet.addRow([
    `Período consultado: ${formatDateLabel(range.from)} al ${formatDateLabel(range.to)}`,
  ]);
  subtitleRow.font = { italic: true, size: 10, color: { argb: 'FF475569' } };
  subtitleRow.commit();

  // Fila 3: Separador en blanco
  sheet.addRow([]).commit();

  // Fila 4: Encabezados de tabla en negrita
  const headerRow = sheet.addRow(columns.map((c) => c.header));
  headerRow.height = 22;
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const spec = columns[colNumber - 1];
    const isNumeric =
      spec?.format === 'CURRENCY' || spec?.format === 'INTEGER' || spec?.format === 'DECIMAL';
    cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: isNumeric ? 'right' : 'left',
      vertical: 'middle',
    };
  });
  headerRow.commit();

  return sheet;
}

/** Agrega una fila de datos con formato tipado y hace `commit()` inmediato al stream. */
export function commitDataRow(
  sheet: ExcelJS.Worksheet,
  columns: readonly SheetColumnSpec[],
  values: readonly unknown[],
): void {
  const row = sheet.addRow([...values]);
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    if (colNumber > columns.length) return;
    cell.font = { size: 10, color: { argb: 'FF111827' } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle' };
    applyCellFormat(cell, columns[colNumber - 1]?.format);
  });
  row.commit();
}

/** Agrega la fila final de totales en negrita y hace `commit()` de la fila y de la hoja. */
export function commitTotalRowAndSheet(
  sheet: ExcelJS.Worksheet,
  columns: readonly SheetColumnSpec[],
  values: readonly unknown[],
): void {
  const row = sheet.addRow([...values]);
  row.height = 22;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    if (colNumber > columns.length) return;
    cell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
    cell.fill = TOTAL_FILL;
    cell.border = TOTAL_BORDER;
    cell.alignment = { vertical: 'middle' };
    applyCellFormat(cell, columns[colNumber - 1]?.format);
  });
  row.commit();
  sheet.commit();
}
