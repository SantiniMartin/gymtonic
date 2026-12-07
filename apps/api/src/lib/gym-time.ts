/** Partes de una fecha vistas desde una zona horaria IANA (ej. "America/Argentina/Buenos_Aires"). */
export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Fecha y hora de `date` en `timeZone`. Lanza RangeError si la zona no existe. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

const pad = (n: number, length = 2) => String(n).padStart(length, '0');

/** Día en `timeZone` como "YYYY-MM-DD". */
export function localDateKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** Mes en `timeZone` como "YYYY-MM". */
export function localPeriod(date: Date, timeZone: string): string {
  return localDateKey(date, timeZone).slice(0, 7);
}

/** Suma (o resta) días a un "YYYY-MM-DD" y devuelve otro "YYYY-MM-DD". */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Milisegundos hasta la próxima vez que en `timeZone` sean las `hour`:00 (0-23).
 * Si ya pasó la hora de hoy, cuenta hasta mañana. Un cambio de horario de verano entre
 * medio puede correr el resultado una hora, y se corrige solo porque se recalcula a diario.
 */
export function msUntilNextLocalHour(
  hour: number,
  timeZone: string,
  now: Date = new Date(),
): number {
  const safeHour = Math.min(23, Math.max(0, Math.floor(hour)));
  const p = zonedParts(now, timeZone);

  // Hora local "disfrazada" de UTC, para poder restar sin preocuparse por el huso.
  const localNow = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  let target = Date.UTC(p.year, p.month - 1, p.day, safeHour, 0, 0);
  if (target <= localNow) target += 24 * 60 * 60 * 1000;

  return target - localNow - now.getMilliseconds();
}
