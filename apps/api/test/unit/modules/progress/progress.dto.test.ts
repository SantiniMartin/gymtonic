import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreateProgressEntryDto,
  ListProgressQueryDto,
  ProfileResponseDto,
  ProgressEntryResponseDto,
  ProgressIdParamsDto,
  UpdateProfileDto,
  UpdateProgressEntryDto,
  parseDateOnly,
} from '../../../../src/modules/progress/progress.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

// Se fija "hoy" para que los tests de fechas no dependan del día en que se corran.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-02T15:00:00.000Z'));
});

afterEach(() => vi.useRealTimers());

describe('parseDateOnly', () => {
  it('acepta una fecha válida y la devuelve a medianoche UTC', () => {
    expect(parseDateOnly('2026-11-20')?.toISOString()).toBe('2026-11-20T00:00:00.000Z');
  });

  it.each(['2026-13-01', '2026-02-30', '20-11-2026', '2026-1-1', '', 'hoy', 20261120, null])(
    'rechaza %j',
    (value) => {
      expect(parseDateOnly(value)).toBeNull();
    },
  );

  it('acepta el 29 de febrero solo en años bisiestos', () => {
    expect(parseDateOnly('2028-02-29')).not.toBeNull();
    expect(parseDateOnly('2027-02-29')).toBeNull();
  });
});

describe('ListProgressQueryDto', () => {
  it('sin query no filtra nada', () => {
    const dto = ListProgressQueryDto.fromQuery({});

    expect(dto.from).toBeUndefined();
    expect(dto.to).toBeUndefined();
  });

  it('acepta un rango válido', () => {
    const dto = ListProgressQueryDto.fromQuery({ from: '2026-09-01', to: '2026-11-30' });

    expect(dto.from?.toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(dto.to?.toISOString()).toBe('2026-11-30T00:00:00.000Z');
  });

  it('acepta solo un extremo del rango', () => {
    expect(ListProgressQueryDto.fromQuery({ from: '2026-09-01' }).to).toBeUndefined();
    expect(ListProgressQueryDto.fromQuery({ to: '2026-09-01' }).from).toBeUndefined();
  });

  it('ignora los filtros vacíos', () => {
    const dto = ListProgressQueryDto.fromQuery({ from: '', to: '' });

    expect(dto.from).toBeUndefined();
    expect(dto.to).toBeUndefined();
  });

  it('acepta un rango de un solo día', () => {
    expect(() =>
      ListProgressQueryDto.fromQuery({ from: '2026-09-01', to: '2026-09-01' }),
    ).not.toThrow();
  });

  it('rechaza fechas con formato inválido juntando los dos errores', () => {
    const error = errorOf(() => ListProgressQueryDto.fromQuery({ from: 'ayer', to: '1/2/2026' }));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(2);
  });

  it('rechaza un rango invertido', () => {
    const error = errorOf(() =>
      ListProgressQueryDto.fromQuery({ from: '2026-11-30', to: '2026-09-01' }),
    );

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });
});

const valid = { weightKg: 78.5, heightCm: 176 };

// El alta y la edición validan igual: se prueban las dos con los mismos casos.
describe.each([
  ['CreateProgressEntryDto', CreateProgressEntryDto],
  ['UpdateProgressEntryDto', UpdateProgressEntryDto],
])('%s', (_name, Dto) => {
  it('acepta peso y altura', () => {
    const dto = Dto.fromBody(valid);

    expect(dto.weightKg).toBe(78.5);
    expect(dto.heightCm).toBe(176);
    expect(dto.notes).toBeNull();
  });

  it('acepta solo el peso o solo la altura', () => {
    expect(Dto.fromBody({ weightKg: 70 }).heightCm).toBeNull();
    expect(Dto.fromBody({ heightCm: 170 }).weightKg).toBeNull();
  });

  it('acepta los límites de los rangos', () => {
    expect(() => Dto.fromBody({ weightKg: 20, heightCm: 50 })).not.toThrow();
    expect(() => Dto.fromBody({ weightKg: 300, heightCm: 250 })).not.toThrow();
  });

  it.each([19.9, 300.1, 0, -70, '70', NaN, Infinity])('rechaza el peso %j', (weightKg) => {
    expect(errorOf(() => Dto.fromBody({ ...valid, weightKg }))?.status).toBe(400);
  });

  it.each([49.9, 250.1, 0, -170, '170', NaN, Infinity])('rechaza la altura %j', (heightCm) => {
    expect(errorOf(() => Dto.fromBody({ ...valid, heightCm }))?.status).toBe(400);
  });

  it('rechaza un body sin peso ni altura', () => {
    const error = errorOf(() => Dto.fromBody({ notes: 'solo una nota' }));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });

  it('rechaza un body vacío o que no es un objeto', () => {
    expect(errorOf(() => Dto.fromBody({}))?.status).toBe(400);
    expect(errorOf(() => Dto.fromBody(undefined))?.status).toBe(400);
  });

  it('junta todos los errores', () => {
    const error = errorOf(() =>
      Dto.fromBody({ weightKg: 5, heightCm: 900, date: 'ayer', notes: 7 }),
    );

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(4);
  });

  it('acepta una fecha de hoy o pasada y rechaza una futura', () => {
    expect(Dto.fromBody({ ...valid, date: '2026-12-02' }).date?.toISOString()).toBe(
      '2026-12-02T00:00:00.000Z',
    );
    expect(Dto.fromBody({ ...valid, date: '2026-01-15' }).date).toBeDefined();
    expect(errorOf(() => Dto.fromBody({ ...valid, date: '2026-12-03' }))?.status).toBe(400);
  });

  it('rechaza una fecha con formato inválido', () => {
    expect(errorOf(() => Dto.fromBody({ ...valid, date: '02/12/2026' }))?.status).toBe(400);
  });

  it('limpia las notas y trata las vacías como null', () => {
    expect(Dto.fromBody({ ...valid, notes: '  Arranca la rutina ' }).notes).toBe(
      'Arranca la rutina',
    );
    expect(Dto.fromBody({ ...valid, notes: '   ' }).notes).toBeNull();
  });

  it('rechaza notas de más de 500 caracteres', () => {
    expect(errorOf(() => Dto.fromBody({ ...valid, notes: 'a'.repeat(501) }))?.status).toBe(400);
    expect(() => Dto.fromBody({ ...valid, notes: 'a'.repeat(500) })).not.toThrow();
  });

  it('ignora campos que no se cargan por acá (edad, id, dueño)', () => {
    const dto = Dto.fromBody({ ...valid, age: 99, id: 'x', memberId: 'otro' });

    expect(dto).not.toHaveProperty('age');
    expect(dto).not.toHaveProperty('id');
    expect(dto).not.toHaveProperty('memberId');
  });
});

describe('CreateProgressEntryDto (fecha por defecto)', () => {
  it('sin fecha usa el día de hoy', () => {
    expect(CreateProgressEntryDto.fromBody(valid).date.toISOString()).toBe(
      '2026-12-02T00:00:00.000Z',
    );
  });
});

describe('UpdateProgressEntryDto (fecha por defecto)', () => {
  it('sin fecha no la toca, para que el registro conserve la suya', () => {
    expect(UpdateProgressEntryDto.fromBody(valid).date).toBeUndefined();
  });
});

describe('ProgressIdParamsDto', () => {
  it('acepta un UUID válido', () => {
    const id = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
    expect(ProgressIdParamsDto.fromParams({ id }).id).toBe(id);
  });

  it('rechaza un id que no es UUID', () => {
    expect(errorOf(() => ProgressIdParamsDto.fromParams({ id: '123' }))?.status).toBe(400);
  });
});

describe('UpdateProfileDto', () => {
  it('acepta una fecha de nacimiento válida', () => {
    expect(UpdateProfileDto.fromBody({ birthDate: '1995-04-12' }).birthDate?.toISOString()).toBe(
      '1995-04-12T00:00:00.000Z',
    );
  });

  it('acepta null para borrar la fecha de nacimiento', () => {
    expect(UpdateProfileDto.fromBody({ birthDate: null }).birthDate).toBeNull();
  });

  it('rechaza un body sin birthDate', () => {
    expect(errorOf(() => UpdateProfileDto.fromBody({}))?.status).toBe(400);
    expect(errorOf(() => UpdateProfileDto.fromBody(undefined))?.status).toBe(400);
  });

  it('rechaza un formato inválido', () => {
    expect(errorOf(() => UpdateProfileDto.fromBody({ birthDate: '12/04/1995' }))?.status).toBe(400);
  });

  it('rechaza fechas futuras o anteriores a 1900', () => {
    expect(errorOf(() => UpdateProfileDto.fromBody({ birthDate: '2026-12-03' }))?.status).toBe(400);
    expect(errorOf(() => UpdateProfileDto.fromBody({ birthDate: '1899-12-31' }))?.status).toBe(400);
  });

  it('acepta a alguien que nació hoy', () => {
    expect(() => UpdateProfileDto.fromBody({ birthDate: '2026-12-02' })).not.toThrow();
  });
});

describe('ProgressEntryResponseDto', () => {
  const entity = {
    id: '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    date: new Date('2026-10-01T00:00:00.000Z'),
    weightKg: { toNumber: () => 78.5 },
    heightCm: { toNumber: () => 176 },
    age: 31,
    notes: 'Arranca la rutina',
  };

  it('convierte decimales a número, la fecha a texto y calcula el IMC', () => {
    expect(ProgressEntryResponseDto.fromEntity(entity)).toEqual({
      id: entity.id,
      date: '2026-10-01',
      weightKg: 78.5,
      heightCm: 176,
      age: 31,
      bmi: 25.3,
      notes: 'Arranca la rutina',
    });
  });

  it('deja el IMC y los datos vacíos en null si no se cargaron', () => {
    const dto = ProgressEntryResponseDto.fromEntity({
      ...entity,
      weightKg: null,
      heightCm: { toNumber: () => 176 },
      age: null,
      notes: null,
    });

    expect(dto).toMatchObject({ weightKg: null, bmi: null, age: null, notes: null });
  });

  it('no expone el dueño ni las fechas internas', () => {
    const dto = ProgressEntryResponseDto.fromEntity({
      ...entity,
      memberId: 'x',
      createdAt: new Date(),
    } as typeof entity);

    expect(dto).not.toHaveProperty('memberId');
    expect(dto).not.toHaveProperty('createdAt');
  });
});

describe('ProfileResponseDto', () => {
  it('devuelve la fecha de nacimiento como texto', () => {
    expect(ProfileResponseDto.fromBirthDate(new Date('1995-04-12T00:00:00.000Z'))).toEqual({
      birthDate: '1995-04-12',
    });
  });

  it('devuelve null si no tiene fecha de nacimiento', () => {
    expect(ProfileResponseDto.fromBirthDate(null)).toEqual({ birthDate: null });
  });
});
