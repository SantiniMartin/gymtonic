import { BUSINESS_RULES } from '../../config/business-rules.js';
import { bodyMassIndex } from '../../lib/body-metrics.js';
import { HttpError } from '../../lib/http-error.js';
import { PaginationDto } from '../../lib/pagination.js';
import { isUuid } from '../../lib/validators.js';

const MAX_SEARCH_LENGTH = 100;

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
  _count: { invoices: number };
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
    );
  }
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
  ) {}

  static fromEntity(e: StudentDetailEntity): StudentDetailDto {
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
    );
  }
}
