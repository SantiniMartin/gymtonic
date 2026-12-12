import { BUSINESS_RULES } from '../../config/business-rules.js';
import { bodyMassIndex } from '../../lib/body-metrics.js';
import { addDaysToDateKey, localDateKey } from '../../lib/gym-time.js';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isUuid } from '../../lib/validators.js';

const MAX_SEARCH_LENGTH = 100;

/** Ventana de la adherencia que ve el entrenador. */
export const ADHERENCE_DAYS = 30;

// ── Entrada ──

/** GET /api/trainer/students?search=&page=&pageSize= */
export class ListStudentsQueryDto {
  constructor(
    public readonly pagination: PaginationDto,
    public readonly search?: string,
  ) {}

  static fromQuery(query: Record<string, unknown>): ListStudentsQueryDto {
    const pagination = PaginationDto.fromQuery(query);
    const raw = query.search;

    if (raw !== undefined && typeof raw !== 'string') {
      throw HttpError.validation(['search: debe ser texto']);
    }
    const search = raw?.trim() || undefined;
    if (search && search.length > MAX_SEARCH_LENGTH) {
      throw HttpError.validation([`search: no puede superar los ${MAX_SEARCH_LENGTH} caracteres`]);
    }

    return new ListStudentsQueryDto(pagination, search);
  }
}

/** Parámetro :id de GET /api/trainer/students/:id */
export class StudentIdParamsDto {
  constructor(public readonly id: string) {}

  static fromParams(params: Record<string, unknown>): StudentIdParamsDto {
    if (!isUuid(params.id)) throw HttpError.validation(['id: debe ser un UUID válido']);
    return new StudentIdParamsDto(params.id);
  }
}

// ── Lo que devuelve el repository ──

/** Datos del usuario que se muestran al entrenador. */
interface StudentUserFields {
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
}

/** Un alumno del listado. `_count.invoices` = cuotas sin pagar con el vencimiento ya pasado. */
export interface StudentListEntity {
  userId: string;
  user: StudentUserFields;
  routines: { id: string; name: string }[];
  accessLogs: { scannedAt: Date }[];
  /** Horarios en que el alumno declaró que entrena. */
  schedules?: { dayOfWeek: number; startTime: string; endTime: string }[];
  _count: { invoices: number };
}

/** Un ejercicio (o el día entero, si `routineExerciseId` es null) marcado como hecho. */
export interface StudentCheckEntity {
  completedAt: Date;
  routineDayId: string;
  routineExerciseId: string | null;
}

/** Un alumno con todo su detalle. */
export interface StudentDetailEntity {
  userId: string;
  birthDate: Date | null;
  membershipStartDate: Date;
  user: StudentUserFields;
  schedules: { id: string; dayOfWeek: number; startTime: string; endTime: string }[];
  progress: {
    id: string;
    date: Date;
    weightKg: { toNumber(): number } | null;
    heightCm: { toNumber(): number } | null;
    age: number | null;
    notes: string | null;
  }[];
  routines: {
    id: string;
    name: string;
    description: string | null;
    startDate: Date;
    endDate: Date | null;
    active: boolean;
  }[];
  routineChecks?: StudentCheckEntity[];
  accessLogs: { scannedAt: Date }[];
  _count: { invoices: number };
}

// ── Salida ──

/** UP_TO_DATE = al día, IN_DEBT = adeuda. */
export type FeeStatus = 'UP_TO_DATE' | 'IN_DEBT';

/** Adeuda si tiene al menos DEBT_WARNING_INVOICES cuotas sin pagar y ya vencidas. */
function feeStatusOf(overdueInvoices: number): FeeStatus {
  return overdueInvoices >= BUSINESS_RULES.DEBT_WARNING_INVOICES ? 'IN_DEBT' : 'UP_TO_DATE';
}

function fullNameOf(user: StudentUserFields): string {
  return `${user.firstName} ${user.lastName}`;
}

/** Las columnas de tipo Date se devuelven como "YYYY-MM-DD". */
function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class ActiveRoutineDto {
  constructor(
    public readonly id: string,
    public readonly name: string,
  ) {}
}

export class StudentListItemDto {
  constructor(
    public readonly id: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly fullName: string,
    public readonly email: string,
    public readonly phone: string | null,
    public readonly lastAccessAt: string | null,
    public readonly activeRoutine: ActiveRoutineDto | null,
    public readonly feeStatus: FeeStatus,
    public readonly overdueInvoices: number,
    public readonly schedules: { dayOfWeek: number; startTime: string; endTime: string }[],
  ) {}

  static fromEntity(e: StudentListEntity): StudentListItemDto {
    const routine = e.routines[0];
    return new StudentListItemDto(
      e.userId,
      e.user.firstName,
      e.user.lastName,
      fullNameOf(e.user),
      e.user.email,
      e.user.phone,
      e.accessLogs[0]?.scannedAt.toISOString() ?? null,
      routine ? new ActiveRoutineDto(routine.id, routine.name) : null,
      feeStatusOf(e._count.invoices),
      e._count.invoices,
      (e.schedules ?? []).map(({ dayOfWeek, startTime, endTime }) => ({
        dayOfWeek,
        startTime,
        endTime,
      })),
    );
  }
}

export interface DayComplianceDto {
  dayId: string;
  /** YYYY-MM-DD (zona del gimnasio) de la última vez que marcó algo de ese día. */
  lastDate: string;
  completedExercises: number;
  /** Marcó el día entero de una sola vez. */
  wholeDay: boolean;
}

export interface AdherenceDto {
  /** Días distintos con al menos un check en los últimos `ADHERENCE_DAYS` días. */
  sessions30d: number;
  lastCheckAt: string | null;
  days: DayComplianceDto[];
}

export function adherenceOf(
  checks: StudentCheckEntity[],
  timeZone: string,
  now: Date = new Date(),
): AdherenceDto {
  const since = addDaysToDateKey(localDateKey(now, timeZone), -(ADHERENCE_DAYS - 1));
  const sessions = new Set<string>();
  const byDay = new Map<string, { date: string; exercises: Set<string>; wholeDay: boolean }>();
  let last: Date | null = null;

  for (const check of checks) {
    const date = localDateKey(check.completedAt, timeZone);
    if (date >= since) sessions.add(date);
    if (!last || check.completedAt > last) last = check.completedAt;

    let day = byDay.get(check.routineDayId);
    if (!day || date > day.date) {
      day = { date, exercises: new Set(), wholeDay: false };
      byDay.set(check.routineDayId, day);
    }
    if (date < day.date) continue;
    if (check.routineExerciseId) day.exercises.add(check.routineExerciseId);
    else day.wholeDay = true;
  }

  return {
    sessions30d: sessions.size,
    lastCheckAt: last?.toISOString() ?? null,
    days: [...byDay].map(([dayId, d]) => ({
      dayId,
      lastDate: d.date,
      completedExercises: d.exercises.size,
      wholeDay: d.wholeDay,
    })),
  };
}

export class StudentScheduleDto {
  constructor(
    public readonly id: string,
    public readonly dayOfWeek: number,
    public readonly startTime: string,
    public readonly endTime: string,
  ) {}

  static fromEntity(s: StudentDetailEntity['schedules'][number]): StudentScheduleDto {
    return new StudentScheduleDto(s.id, s.dayOfWeek, s.startTime, s.endTime);
  }
}

export class StudentProgressDto {
  constructor(
    public readonly id: string,
    public readonly date: string,
    public readonly weightKg: number | null,
    public readonly heightCm: number | null,
    public readonly age: number | null,
    public readonly bmi: number | null,
    public readonly notes: string | null,
  ) {}

  static fromEntity(p: StudentDetailEntity['progress'][number]): StudentProgressDto {
    const weightKg = p.weightKg?.toNumber() ?? null;
    const heightCm = p.heightCm?.toNumber() ?? null;

    return new StudentProgressDto(
      p.id,
      dateOnly(p.date),
      weightKg,
      heightCm,
      p.age,
      bodyMassIndex(weightKg, heightCm),
      p.notes,
    );
  }
}
export class StudentRoutineDto {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly startDate: string,
    public readonly endDate: string | null,
    public readonly active: boolean,
  ) {}

  static fromEntity(r: StudentDetailEntity['routines'][number]): StudentRoutineDto {
    return new StudentRoutineDto(
      r.id,
      r.name,
      r.description,
      dateOnly(r.startDate),
      r.endDate ? dateOnly(r.endDate) : null,
      r.active,
    );
  }
}

export class StudentDetailDto {
  constructor(
    public readonly id: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly fullName: string,
    public readonly email: string,
    public readonly phone: string | null,
    public readonly birthDate: string | null,
    public readonly membershipStartDate: string,
    public readonly lastAccessAt: string | null,
    public readonly feeStatus: FeeStatus,
    public readonly overdueInvoices: number,
    public readonly activeRoutine: StudentRoutineDto | null,
    public readonly schedules: StudentScheduleDto[],
    public readonly progress: StudentProgressDto[],
    public readonly routines: StudentRoutineDto[],
    public readonly adherence: AdherenceDto,
  ) {}

  static fromEntity(e: StudentDetailEntity, timeZone = 'UTC'): StudentDetailDto {
    const routines = e.routines.map(StudentRoutineDto.fromEntity);

    return new StudentDetailDto(
      e.userId,
      e.user.firstName,
      e.user.lastName,
      fullNameOf(e.user),
      e.user.email,
      e.user.phone,
      e.birthDate ? dateOnly(e.birthDate) : null,
      dateOnly(e.membershipStartDate),
      e.accessLogs[0]?.scannedAt.toISOString() ?? null,
      feeStatusOf(e._count.invoices),
      e._count.invoices,
      routines.find((r) => r.active) ?? null,
      e.schedules.map(StudentScheduleDto.fromEntity),
      e.progress.map(StudentProgressDto.fromEntity),
      routines,
      adherenceOf(e.routineChecks ?? [], timeZone),
    );
  }
}
