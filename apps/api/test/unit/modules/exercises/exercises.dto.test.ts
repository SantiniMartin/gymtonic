import type { ExerciseCache } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ExerciseExternalIdParamsDto,
  ExerciseResponseDto,
  ListExercisesQueryDto,
} from '../../../../src/modules/exercises/exercises.dto.js';

describe('ListExercisesQueryDto', () => {
  it('aplica valores por defecto y normaliza filtros a minúsculas', () => {
    const dto = ListExercisesQueryDto.fromQuery({
      search: '  Bench Press  ',
      bodyPart: ' CHEST ',
      equipment: ' Barbell ',
      target: ' Pectorals ',
      page: '2',
      pageSize: '15',
    });

    expect(dto.search).toBe('Bench Press');
    expect(dto.bodyPart).toBe('chest');
    expect(dto.equipment).toBe('barbell');
    expect(dto.target).toBe('pectorals');
    expect(dto.pagination.page).toBe(2);
    expect(dto.pagination.pageSize).toBe(15);
    expect(dto.pagination.skip).toBe(15);
  });

  it('acumula errores de filtros y paginación en un solo 400', () => {
    try {
      ListExercisesQueryDto.fromQuery({
        bodyPart: ['chest', 'back'],
        page: '0',
        pageSize: '500',
      });
      expect.fail('debería lanzar');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(3);
    }
  });
});

describe('ExerciseExternalIdParamsDto', () => {
  it('acepta ids alfanuméricos válidos y rechaza vacíos o con caracteres inválidos', () => {
    expect(ExerciseExternalIdParamsDto.fromParams({ externalId: 'EIeI8Vf' }).externalId).toBe(
      'EIeI8Vf',
    );
    expect(() => ExerciseExternalIdParamsDto.fromParams({ externalId: '   ' })).toThrow(HttpError);
    expect(() => ExerciseExternalIdParamsDto.fromParams({ externalId: 'con espacio' })).toThrow(
      HttpError,
    );
  });
});

describe('ExerciseResponseDto', () => {
  it('convierte ExerciseCache a DTO asegurando instructions como arreglo de strings', () => {
    const entity: ExerciseCache = {
      externalId: 'EIeI8Vf',
      name: 'barbell bench press',
      gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
      targetMuscles: ['pectorals'],
      bodyParts: ['chest'],
      equipments: ['barbell'],
      secondaryMuscles: ['triceps'],
      instructions: ['Step:1 Preparar', 123, 'Step:2 Empujar'],
      fetchedAt: new Date('2026-12-01T10:00:00Z'),
    };

    const dto = ExerciseResponseDto.fromEntity(entity);

    expect(dto).toEqual({
      externalId: 'EIeI8Vf',
      name: 'Press de banca con barra',
      originalName: 'barbell bench press',
      gifUrl: 'https://static.exercisedb.dev/media/EIeI8Vf.gif',
      targetMuscles: ['pectorals'],
      bodyParts: ['chest'],
      equipments: ['barbell'],
      secondaryMuscles: ['triceps'],
      instructions: ['Preparar', 'Empujar'],
    });
  });
});
