import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  CreateTrainerRoutineDto,
  ListTrainerRoutinesQueryDto,
  UpdateTrainerRoutineDto,
} from '../../../../src/modules/routines/routines.dto.js';

const MEMBER_ID = '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

const validPayload = {
  memberId: MEMBER_ID,
  name: '  Hipertrofia 4 días  ',
  description: '  Foco en tren superior e inferior  ',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  days: [
    {
      title: '  Día 1 - Empuje  ',
      dayOfWeek: 1,
      exercises: [
        {
          exerciseExternalId: ' ex-001 ',
          sets: 4,
          reps: ' 8-10 ',
          restSec: 90,
          weightKg: 60.5,
          notes: '  Controlar la bajada  ',
        },
      ],
    },
  ],
};

describe('ListTrainerRoutinesQueryDto', () => {
  it('acepta query vacía', () => {
    const dto = ListTrainerRoutinesQueryDto.fromQuery({});
    expect(dto.memberId).toBeUndefined();
    expect(dto.active).toBeUndefined();
  });

  it('parsea memberId y active correctamente', () => {
    const dto = ListTrainerRoutinesQueryDto.fromQuery({
      memberId: MEMBER_ID,
      active: 'false',
    });
    expect(dto.memberId).toBe(MEMBER_ID);
    expect(dto.active).toBe(false);
  });

  it('junta todos los errores de query inválidos', () => {
    try {
      ListTrainerRoutinesQueryDto.fromQuery({ memberId: 'malo', active: 'si' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(2);
    }
  });
});

describe('CreateTrainerRoutineDto', () => {
  it('normaliza strings y asigna órdenes por defecto', () => {
    const dto = CreateTrainerRoutineDto.fromBody(validPayload);

    expect(dto.memberId).toBe(MEMBER_ID);
    expect(dto.name).toBe('Hipertrofia 4 días');
    expect(dto.description).toBe('Foco en tren superior e inferior');
    expect(dto.startDate).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(dto.endDate).toEqual(new Date('2026-12-31T00:00:00.000Z'));
    expect(dto.active).toBe(true);
    expect(dto.days).toEqual([
      {
        order: 1,
        dayOfWeek: 1,
        title: 'Día 1 - Empuje',
        exercises: [
          {
            exerciseExternalId: 'ex-001',
            order: 1,
            sets: 4,
            reps: '8-10',
            restSec: 90,
            weightKg: 60.5,
            notes: 'Controlar la bajada',
          },
        ],
      },
    ]);
  });

  it('rechaza órdenes de día duplicados', () => {
    const payload = {
      ...validPayload,
      days: [
        { order: 1, title: 'Día A', exercises: validPayload.days[0].exercises },
        { order: 1, title: 'Día B', exercises: validPayload.days[0].exercises },
      ],
    };

    expect(() => CreateTrainerRoutineDto.fromBody(payload)).toThrow(HttpError);
  });

  it('rechaza endDate anterior a startDate', () => {
    expect(() =>
      CreateTrainerRoutineDto.fromBody({
        ...validPayload,
        startDate: '2026-12-15',
        endDate: '2026-12-01',
      }),
    ).toThrow(HttpError);
  });

  it('junta todos los errores cuando faltan campos obligatorios', () => {
    try {
      CreateTrainerRoutineDto.fromBody({
        memberId: 'no-uuid',
        name: '   ',
        days: [],
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(3);
    }
  });

  it('valida campos de cada ejercicio', () => {
    try {
      CreateTrainerRoutineDto.fromBody({
        ...validPayload,
        days: [
          {
            title: 'Día 1',
            dayOfWeek: 9,
            exercises: [
              {
                exerciseExternalId: '',
                sets: 0,
                reps: '',
                restSec: -5,
                weightKg: -10,
              },
            ],
          },
        ],
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(6);
    }
  });
});

describe('UpdateTrainerRoutineDto', () => {
  it('rechaza un body vacío sin campos para actualizar', () => {
    expect(() => UpdateTrainerRoutineDto.fromBody({})).toThrow(HttpError);
  });

  it('acepta actualización parcial de metadatos', () => {
    const dto = UpdateTrainerRoutineDto.fromBody({
      name: '  Fuerza v2  ',
      active: false,
      endDate: null,
    });

    expect(dto.name).toBe('Fuerza v2');
    expect(dto.active).toBe(false);
    expect(dto.endDate).toBeNull();
    expect(dto.days).toBeUndefined();
  });

  it('rechaza endDate anterior a startDate cuando vienen ambos', () => {
    expect(() =>
      UpdateTrainerRoutineDto.fromBody({
        startDate: '2026-12-20',
        endDate: '2026-12-10',
      }),
    ).toThrow(HttpError);
  });
});
