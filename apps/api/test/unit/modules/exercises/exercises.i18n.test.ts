import { describe, expect, it } from 'vitest';
import { ExerciseResponseDto } from '../../../../src/modules/exercises/exercises.dto.js';
import {
  translateMuscle,
  translateName,
  translateSteps,
} from '../../../../src/modules/exercises/i18n/translate.js';

describe('traducción de ejercicios', () => {
  it('traduce el nombre por id y los pasos por su texto, sin el prefijo Step', () => {
    expect(translateName('qXTaZnJ', 'barbell full squat')).toBe('Sentadilla completa con barra');
    expect(
      translateSteps(['Step:1 Brace the torso and align the wrists with the forearms.', 7]),
    ).toEqual(['Activá el torso y alineá las muñecas con los antebrazos.']);
    expect(translateMuscle('pectorals')).toBe('pectorales');
  });

  it('lo que no está traducido queda en inglés', () => {
    expect(translateName('zzzzzzz', 'weird move')).toBe('weird move');
    expect(translateSteps(['Step:2 Do a brand new thing.'])).toEqual(['Do a brand new thing.']);
    expect(translateSteps(null)).toEqual([]);
  });

  it('la respuesta incluye el nombre original solo cuando se tradujo', () => {
    const entity = {
      externalId: 'qXTaZnJ',
      name: 'barbell full squat',
      gifUrl: null,
      targetMuscles: [],
      bodyParts: [],
      equipments: [],
      secondaryMuscles: [],
      instructions: [],
      fetchedAt: new Date(),
    };

    expect(ExerciseResponseDto.fromEntity(entity)).toMatchObject({
      name: 'Sentadilla completa con barra',
      originalName: 'barbell full squat',
    });
    expect(
      ExerciseResponseDto.fromEntity({ ...entity, externalId: 'zzzzzzz' }).originalName,
    ).toBeNull();
  });
});
