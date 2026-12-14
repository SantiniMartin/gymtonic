/** Traduce los registros de auditoría del API a textos de negocio, sin mostrar JSON. */
import { money } from './front-desk';
import { summarizeAvailability, type TimeSlot } from './schedule';
import { periodName, span } from './shifts';

export interface AuditLog {
  id: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  diff: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditPage {
  items: AuditLog[];
  total: number;
}

/** Devuelve el nombre de un usuario por su id, o null si no se conoce. */
export type NameOf = (id: string) => string | null;

export const AUDIT_PAGE_SIZE = 10;

export const MODULES: Record<string, string> = {
  User: 'Usuarios y roles',
  Payment: 'Cobros y reintegros',
  Invoice: 'Cuotas',
  MembershipPrice: 'Tarifas',
  Payroll: 'Nómina',
  TrainerShift: 'Turnos',
};

const ACTIONS: Record<string, string> = {
  USER_CREATED: 'Alta de usuario',
  USER_UPDATED: 'Edición de usuario',
  USER_ROLE_CHANGED: 'Cambio de rol',
  USER_STATUS_CHANGED: 'Cambio de estado',
  USER_DELETED: 'Baja de usuario',
  MEMBER_QR_ROTATED: 'Nuevo código QR',
  MANUAL_PAYMENT_RECORDED: 'Cobro manual en caja',
  PAYMENT_REFUNDED: 'Reintegro de pago',
  BILLING_JOB_EXECUTED: 'Emisión de cuotas',
  MEMBERSHIP_PRICE_CREATED: 'Actualización de tarifa',
  PAYROLL_GENERATED: 'Cálculo de nómina',
  PAYROLL_PAID: 'Liquidación abonada',
  SHIFT_CORRECTED: 'Corrección de turno',
  SHIFT_CREATED: 'Turno agregado a mano',
};

export const actionLabel = (action: string): string => ACTIONS[action] ?? 'Otro movimiento';
export const moduleLabel = (entity: string): string => MODULES[entity] ?? 'Otro módulo';
export const reference = (log: AuditLog): string =>
  log.entityId ? `#${log.entityId.slice(0, 8)}` : '—';

const FIELDS: Record<string, string> = {
  firstName: 'Nombre',
  lastName: 'Apellido',
  email: 'Email',
  phone: 'Teléfono',
  role: 'Rol',
  status: 'Estado',
  invoiceStatus: 'Estado de la cuota',
  specialty: 'Especialidad',
  bio: 'Presentación',
  availability: 'Disponibilidad en sala',
  hourlyRate: 'Valor hora',
  perStudentRate: 'Bono por alumno',
  amount: 'Importe',
  total: 'Total',
  priceAmount: 'Valor de la cuota',
  validFrom: 'Vigente desde',
  referenceDate: 'Fecha de referencia',
  period: 'Período',
  method: 'Medio de pago',
  memberId: 'Socio',
  trainerId: 'Entrenador',
  checkIn: 'Ingreso',
  checkOut: 'Egreso',
  durationMinutes: 'Duración',
  generatedCount: 'Nóminas nuevas',
  updatedCount: 'Nóminas actualizadas',
  skippedPaidCount: 'Nóminas pagadas sin cambios',
  createdCount: 'Cuotas emitidas',
  skippedCount: 'Socios que ya la tenían',
  markedOverdueCount: 'Cuotas marcadas como vencidas',
};

const VALUES: Record<string, string> = {
  MEMBER: 'Socio',
  TRAINER: 'Entrenador',
  ADMIN: 'Administrador',
  ACTIVE: 'Activo',
  INACTIVE: 'Inactivo',
  PENDING: 'Pendiente',
  PAID: 'Pagada',
  OVERDUE: 'Vencida',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
  REFUNDED: 'Reintegrado',
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  MERCADOPAGO: 'Mercado Pago',
};

const MONEY = new Set(['amount', 'total', 'priceAmount', 'hourlyRate', 'perStudentRate']);
const PERSON = new Set(['memberId', 'trainerId']);
/** Campos de texto libre: se muestran tal cual, sin traducir. */
const FREE_TEXT = new Set(['firstName', 'lastName', 'email', 'phone', 'specialty', 'bio']);
/** Datos internos o que ya se muestran aparte. */
const HIDDEN = new Set(['invoiceId', 'note', 'notes', 'reason', 'releasedStudents']);

type Data = Record<string, unknown>;

const isData = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Junta los objetos anidados (por ejemplo, el perfil de entrenador) en un solo nivel. */
function flatten(value: unknown): Data {
  if (!isData(value)) return {};
  return Object.entries(value).reduce<Data>(
    (all, [key, v]) => Object.assign(all, isData(v) ? flatten(v) : { [key]: v }),
    {},
  );
}

const day = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
const two = (n: number) => String(n).padStart(2, '0');

export function dateTime(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} · ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function formatValue(key: string, value: unknown, nameOf: NameOf): string {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'availability' && Array.isArray(value)) {
    return summarizeAvailability(value as TimeSlot[]) || 'Sin horarios';
  }
  if (typeof value === 'number') {
    if (MONEY.has(key)) return money(value);
    if (key === 'durationMinutes') return span(value);
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value !== 'string') return '—';
  if (PERSON.has(key)) return nameOf(value) ?? 'Usuario eliminado';
  if (FREE_TEXT.has(key)) return value;
  if (key === 'checkIn' || key === 'checkOut') return dateTime(value);
  if (key === 'validFrom' || key === 'referenceDate') return day(value);
  if (key === 'period') return periodName(value);
  return VALUES[value] ?? value;
}

export interface Change {
  label: string;
  /** undefined: el dato no existía antes (alta o dato informativo). */
  before?: string;
  after?: string;
}

/** Los campos de un registro, listos para las tarjetas ANTES → AHORA. */
export function changes(log: AuditLog, nameOf: NameOf): Change[] {
  const diff = log.diff ?? {};
  const structured = 'before' in diff || 'after' in diff;
  const before = flatten(diff.before);
  // Los registros sin before/after (emisión de cuotas, cálculo de nómina) son datos sueltos.
  const after = structured ? flatten(diff.after) : flatten(diff);

  const list: Change[] = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => !HIDDEN.has(key))
    .map((key) => ({
      label: FIELDS[key] ?? 'Otro dato',
      ...(key in before && { before: formatValue(key, before[key], nameOf) }),
      ...(key in after && { after: formatValue(key, after[key], nameOf) }),
    }));

  const released = diff.releasedStudents;
  if (isData(released)) {
    const to = typeof released.reassignedTo === 'string' ? nameOf(released.reassignedTo) : null;
    list.push({
      label: 'Alumnos del entrenador',
      after: `${released.studentsCount ?? 0} ${to ? `reasignados a ${to}` : 'sin entrenador'}`,
    });
  }
  return list;
}

/** Motivo o nota que escribió el administrador. */
export function reason(log: AuditLog): string | null {
  const diff = log.diff ?? {};
  const after = isData(diff.after) ? diff.after : {};
  const text = [diff.note, after.reason, after.notes].find((v) => typeof v === 'string' && v);
  return (text as string | undefined) ?? null;
}

/** Ids de usuarios que aparecen en un registro, para buscar sus nombres. */
export function userIds(log: AuditLog): string[] {
  const diff = log.diff ?? {};
  const released = isData(diff.releasedStudents) ? diff.releasedStudents.reassignedTo : null;
  const sides = [diff, flatten(diff.before), flatten(diff.after)];
  return [
    log.actorId,
    log.entity === 'User' ? log.entityId : null,
    released,
    ...sides.flatMap((side) => [...PERSON].map((key) => side[key])),
  ].filter((id): id is string => typeof id === 'string' && id !== '');
}

/** Nombre guardado en el propio registro: sirve si el usuario ya fue eliminado. */
function storedName(log: AuditLog): string | null {
  const diff = log.diff ?? {};
  const data = { ...flatten(diff.before), ...flatten(diff.after) };
  const name = [data.firstName, data.lastName].filter(Boolean).join(' ');
  return name || (typeof data.email === 'string' ? data.email : null);
}

/** La columna "Registro afectado": quién o qué cambió. */
export function subject(log: AuditLog, nameOf: NameOf): string {
  const diff = log.diff ?? {};
  const data: Data = { ...flatten(diff), ...flatten(diff.after) };
  const person = (id: unknown) => (typeof id === 'string' ? nameOf(id) : null);
  const value = (key: string) => (key in data ? formatValue(key, data[key], nameOf) : null);
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ');

  switch (log.entity) {
    case 'User':
      return person(log.entityId) ?? storedName(log) ?? `Usuario ${reference(log)}`;
    case 'Payment':
      return (
        join(person(data.memberId), value('period'), value('amount')) || `Pago ${reference(log)}`
      );
    case 'MembershipPrice':
      return join('Cuota mensual', value('amount'));
    case 'Payroll':
      return join(person(data.trainerId), value('period')) || `Nómina ${reference(log)}`;
    case 'TrainerShift':
      return join(person(data.trainerId), `Turno ${reference(log)}`);
    case 'Invoice':
      return join('Cuotas', value('period'));
    default:
      return reference(log);
  }
}
