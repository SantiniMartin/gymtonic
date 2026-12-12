import { describe, expect, it } from 'vitest';
import {
  ListStudentsQueryDto,
  StudentDetailDto,
  StudentIdParamsDto,
  StudentListItemDto,
  adherenceOf,
} from '../../../../src/modules/trainer-students/trainer-students.dto.js';
import type {
  StudentDetailEntity,
  StudentListEntity,
} from '../../../../src/modules/trainer-students/trainer-students.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

describe('ListStudentsQueryDto', () => {
  it('usa los valores por defecto si no hay query', () => {
    const dto = ListStudentsQueryDto.fromQuery({});

    expect(dto.pagination.page).toBe(1);
    expect(dto.pagination.pageSize).toBe(20);
    expect(dto.search).toBeUndefined();
  });

  it('pagina y limpia el texto de búsqueda', () => {
    const dto = ListStudentsQueryDto.fromQuery({ search: '  juan ', page: '2', pageSize: '5' });

    expect(dto.search).toBe('juan');
    expect(dto.pagination.page).toBe(2);
    expect(dto.pagination.skip).toBe(5);
  });

  it('ignora una búsqueda vacía o de solo espacios', () => {
    expect(ListStudentsQueryDto.fromQuery({ search: '' }).search).toBeUndefined();
    expect(ListStudentsQueryDto.fromQuery({ search: '   ' }).search).toBeUndefined();
  });

  it('rechaza una búsqueda que no es texto', () => {
    expect(errorOf(() => ListStudentsQueryDto.fromQuery({ search: ['a', 'b'] }))?.status).toBe(400);
  });

  it('rechaza una búsqueda de más de 100 caracteres', () => {
    expect(errorOf(() => ListStudentsQueryDto.fromQuery({ search: 'a'.repeat(101) }))?.status).toBe(
      400,
    );
  });

  it('rechaza una página inválida', () => {
    expect(errorOf(() => ListStudentsQueryDto.fromQuery({ page: '0' }))?.status).toBe(400);
  });
});

describe('StudentIdParamsDto', () => {
  it('acepta un UUID válido', () => {
    const id = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
    expect(StudentIdParamsDto.fromParams({ id }).id).toBe(id);
  });

  it('rechaza un id que no es UUID', () => {
    expect(errorOf(() => StudentIdParamsDto.fromParams({ id: '123' }))?.status).toBe(400);
  });
});

const user = {
  firstName: 'Juan',
  lastName: 'Pérez',
  email: 'juan.perez@gymtonic.local',
  phone: '3777-123456',
};

function listEntity(overrides: Partial<StudentListEntity> = {}): StudentListEntity {
  return {
    userId: '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    user,
    routines: [],
    accessLogs: [],
    _count: { invoices: 0 },
    ...overrides,
  };
}

describe('StudentListItemDto', () => {
  it('arma el nombre completo y deja vacíos el ingreso y la rutina si no hay', () => {
    const dto = StudentListItemDto.fromEntity(listEntity());

    expect(dto.fullName).toBe('Juan Pérez');
    expect(dto.email).toBe('juan.perez@gymtonic.local');
    expect(dto.lastAccessAt).toBeNull();
    expect(dto.activeRoutine).toBeNull();
  });

  it('incluye la rutina activa y el último ingreso', () => {
    const dto = StudentListItemDto.fromEntity(
      listEntity({
        routines: [{ id: 'r-1', name: 'Fuerza A' }],
        accessLogs: [{ scannedAt: new Date('2026-11-20T10:30:00.000Z') }],
      }),
    );

    expect(dto.activeRoutine).toEqual({ id: 'r-1', name: 'Fuerza A' });
    expect(dto.lastAccessAt).toBe('2026-11-20T10:30:00.000Z');
  });

  it('con 0 cuotas vencidas está al día', () => {
    const dto = StudentListItemDto.fromEntity(listEntity({ _count: { invoices: 0 } }));

    expect(dto.feeStatus).toBe('UP_TO_DATE');
    expect(dto.overdueInvoices).toBe(0);
  });

  it.each([1, 2, 5])('con %i cuota(s) vencida(s) adeuda', (invoices) => {
    const dto = StudentListItemDto.fromEntity(listEntity({ _count: { invoices } }));

    expect(dto.feeStatus).toBe('IN_DEBT');
    expect(dto.overdueInvoices).toBe(invoices);
  });

  it('no expone el estado interno del perfil ni datos de cobro', () => {
    const dto = StudentListItemDto.fromEntity(listEntity());

    expect(dto).not.toHaveProperty('userId');
    expect(dto).not.toHaveProperty('qrSecret');
    expect(dto).not.toHaveProperty('invoices');
    expect(dto).not.toHaveProperty('passwordHash');
  });
});

function detailEntity(overrides: Partial<StudentDetailEntity> = {}): StudentDetailEntity {
  return {
    userId: '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    birthDate: new Date('1995-04-12T00:00:00.000Z'),
    membershipStartDate: new Date('2026-01-15T00:00:00.000Z'),
    user,
    schedules: [{ id: 's-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:30' }],
    progress: [
      {
        id: 'p-1',
        date: new Date('2026-10-01T00:00:00.000Z'),
        weightKg: { toNumber: () => 78.5 },
        heightCm: { toNumber: () => 176 },
        age: 31,
        notes: 'Arranca la rutina',
      },
    ],
    routines: [
      {
        id: 'r-2',
        name: 'Fuerza B',
        description: null,
        startDate: new Date('2026-10-15T00:00:00.000Z'),
        endDate: null,
        active: true,
      },
      {
        id: 'r-1',
        name: 'Fuerza A',
        description: 'Primera etapa',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-10-14T00:00:00.000Z'),
        active: false,
      },
    ],
    accessLogs: [{ scannedAt: new Date('2026-11-20T10:30:00.000Z') }],
    _count: { invoices: 1 },
    ...overrides,
  };
}

describe('StudentDetailDto', () => {
  it('arma el detalle con datos, horarios, progreso e historial de rutinas', () => {
    const dto = StudentDetailDto.fromEntity(detailEntity());

    expect(dto.id).toBe('3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f');
    expect(dto.fullName).toBe('Juan Pérez');
    expect(dto.birthDate).toBe('1995-04-12');
    expect(dto.membershipStartDate).toBe('2026-01-15');
    expect(dto.lastAccessAt).toBe('2026-11-20T10:30:00.000Z');
    expect(dto.schedules).toEqual([
      { id: 's-1', dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
    ]);
    expect(dto.routines).toHaveLength(2);
  });

  it('convierte los decimales del progreso a número y la fecha a texto', () => {
    const dto = StudentDetailDto.fromEntity(detailEntity());

    expect(dto.progress).toEqual([
      {
        id: 'p-1',
        date: '2026-10-01',
        weightKg: 78.5,
        heightCm: 176,
        age: 31,
        bmi: 25.3,
        notes: 'Arranca la rutina',
      },
    ]);
  });

  it('deja en null los datos de progreso que no se cargaron', () => {
    const dto = StudentDetailDto.fromEntity(
      detailEntity({
        progress: [
          {
            id: 'p-2',
            date: new Date('2026-10-08T00:00:00.000Z'),
            weightKg: null,
            heightCm: null,
            age: null,
            notes: null,
          },
        ],
      }),
    );

    expect(dto.progress[0]).toMatchObject({
      weightKg: null,
      heightCm: null,
      age: null,
      notes: null,
    });
  });

  it('la rutina activa es la que tiene active en verdadero', () => {
    const dto = StudentDetailDto.fromEntity(detailEntity());

    expect(dto.activeRoutine?.id).toBe('r-2');
    expect(dto.activeRoutine?.endDate).toBeNull();
    expect(dto.routines[1]).toMatchObject({ id: 'r-1', endDate: '2026-10-14', active: false });
  });

  it('sin rutinas activas, la rutina activa es null', () => {
    const dto = StudentDetailDto.fromEntity(
      detailEntity({ routines: [detailEntity().routines[1]!] }),
    );

    expect(dto.activeRoutine).toBeNull();
  });

  it('maneja un alumno sin fecha de nacimiento, ingresos ni datos cargados', () => {
    const dto = StudentDetailDto.fromEntity(
      detailEntity({
        birthDate: null,
        accessLogs: [],
        schedules: [],
        progress: [],
        routines: [],
        _count: { invoices: 0 },
      }),
    );

    expect(dto.birthDate).toBeNull();
    expect(dto.lastAccessAt).toBeNull();
    expect(dto.schedules).toEqual([]);
    expect(dto.progress).toEqual([]);
    expect(dto.routines).toEqual([]);
    expect(dto.feeStatus).toBe('UP_TO_DATE');
  });

  it('con 1 cuota vencida adeuda, con 0 está al día', () => {
    expect(StudentDetailDto.fromEntity(detailEntity({ _count: { invoices: 1 } })).feeStatus).toBe(
      'IN_DEBT',
    );
    expect(StudentDetailDto.fromEntity(detailEntity({ _count: { invoices: 0 } })).feeStatus).toBe(
      'UP_TO_DATE',
    );
  });

  it('no expone el secreto del QR, los datos de cobro ni la contraseña', () => {
    const dto = StudentDetailDto.fromEntity(detailEntity());

    expect(dto).not.toHaveProperty('userId');
    expect(dto).not.toHaveProperty('qrSecret');
    expect(dto).not.toHaveProperty('invoices');
    expect(dto).not.toHaveProperty('passwordHash');
  });
});

describe('adherenceOf', () => {
  const zone = 'America/Argentina/Buenos_Aires';
  const now = new Date('2026-12-12T15:00:00.000Z');
  const check = (iso: string, routineDayId: string, routineExerciseId: string | null = null) => ({
    completedAt: new Date(iso),
    routineDayId,
    routineExerciseId,
  });

  it('cuenta las sesiones del mes por día local y resume la última vez de cada día', () => {
    const result = adherenceOf(
      [
        check('2026-12-10T21:00:00Z', 'd1', 'e1'),
        check('2026-12-10T21:05:00Z', 'd1', 'e2'),
        // 23:30 del 10/12 en Argentina, aunque en UTC ya sea 11/12: misma sesión.
        check('2026-12-11T02:30:00Z', 'd1', 'e3'),
        check('2026-12-01T20:00:00Z', 'd1', 'e9'),
        check('2026-10-01T20:00:00Z', 'd2'),
      ],
      zone,
      now,
    );

    expect(result.sessions30d).toBe(2);
    expect(result.lastCheckAt).toBe('2026-12-11T02:30:00.000Z');
    expect(result.days).toEqual([
      { dayId: 'd1', lastDate: '2026-12-10', completedExercises: 3, wholeDay: false },
      { dayId: 'd2', lastDate: '2026-10-01', completedExercises: 0, wholeDay: true },
    ]);
  });

  it('sin checks no hay sesiones', () => {
    expect(adherenceOf([], zone, now)).toEqual({ sessions30d: 0, lastCheckAt: null, days: [] });
  });
});
