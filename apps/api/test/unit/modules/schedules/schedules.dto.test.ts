import type { Schedule } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  CreateScheduleDto,
  ScheduleIdParamsDto,
  ScheduleResponseDto,
  UpdateScheduleDto,
} from '../../../../src/modules/schedules/schedules.dto.js';

function errorOf(fn: () => unknown): { status?: number; details?: string[] } | undefined {
  try {
    fn();
  } catch (error) {
    return error as { status?: number; details?: string[] };
  }
  return undefined;
}

const valid = { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' };

// El alta y la edición validan exactamente igual: se prueban las dos con los mismos casos.
describe.each([
  ['CreateScheduleDto', CreateScheduleDto],
  ['UpdateScheduleDto', UpdateScheduleDto],
])('%s', (_name, Dto) => {
  it('acepta un horario válido', () => {
    const dto = Dto.fromBody(valid);

    expect(dto.dayOfWeek).toBe(1);
    expect(dto.startTime).toBe('08:00');
    expect(dto.endTime).toBe('09:30');
  });

  it('acepta los días 0 (domingo) y 6 (sábado)', () => {
    expect(Dto.fromBody({ ...valid, dayOfWeek: 0 }).dayOfWeek).toBe(0);
    expect(Dto.fromBody({ ...valid, dayOfWeek: 6 }).dayOfWeek).toBe(6);
  });

  it('rechaza un body vacío juntando todos los errores', () => {
    const error = errorOf(() => Dto.fromBody({}));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(3);
  });

  it.each([7, -1, 1.5, '1', null])('rechaza el día %j', (dayOfWeek) => {
    expect(errorOf(() => Dto.fromBody({ ...valid, dayOfWeek }))?.status).toBe(400);
  });

  it.each(['8:00', '24:00', '08:60', '0800', '', 800])('rechaza la hora %j', (time) => {
    expect(errorOf(() => Dto.fromBody({ ...valid, startTime: time }))?.status).toBe(400);
    expect(errorOf(() => Dto.fromBody({ ...valid, endTime: time }))?.status).toBe(400);
  });

  it('rechaza un horario que termina antes de empezar', () => {
    const error = errorOf(() => Dto.fromBody({ ...valid, startTime: '10:00', endTime: '09:00' }));

    expect(error?.status).toBe(400);
    expect(error?.details).toHaveLength(1);
  });

  it('rechaza un horario que termina justo cuando empieza', () => {
    expect(
      errorOf(() => Dto.fromBody({ ...valid, startTime: '09:00', endTime: '09:00' }))?.status,
    ).toBe(400);
  });

  it('rechaza un body que no es un objeto', () => {
    expect(errorOf(() => Dto.fromBody(undefined))?.status).toBe(400);
  });
});

describe('ScheduleIdParamsDto', () => {
  it('acepta un UUID válido', () => {
    const id = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
    expect(ScheduleIdParamsDto.fromParams({ id }).id).toBe(id);
  });

  it('rechaza un id que no es UUID', () => {
    expect(errorOf(() => ScheduleIdParamsDto.fromParams({ id: '123' }))?.status).toBe(400);
  });
});

describe('ScheduleResponseDto', () => {
  it('devuelve solo los datos del horario, sin el dueño ni las fechas internas', () => {
    const entity: Schedule = {
      id: '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
      memberId: '9a8b7c6d-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
      dayOfWeek: 3,
      startTime: '18:00',
      endTime: '19:30',
      createdAt: new Date('2026-11-01T10:00:00.000Z'),
      updatedAt: new Date('2026-11-02T10:00:00.000Z'),
    };

    const dto = ScheduleResponseDto.fromEntity(entity);

    expect(dto).toEqual({
      id: entity.id,
      dayOfWeek: 3,
      startTime: '18:00',
      endTime: '19:30',
    });
    expect(dto).not.toHaveProperty('memberId');
    expect(dto).not.toHaveProperty('createdAt');
  });
});
