import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  bodyPartLabel,
  equipmentLabel,
  exerciseName,
  exerciseSteps,
  originalName,
  muscleLabel,
  stripStepPrefix,
} from '@/lib/exercise-i18n';
import { ExerciseDetail } from '@/components/routines/ExerciseDetail';
import type { RoutineExercise } from '@/lib/routines';

describe('diccionarios', () => {
  it('traducen músculos, partes del cuerpo y equipamiento', () => {
    expect(muscleLabel('latissimus dorsi')).toBe('Dorsal ancho');
    expect(muscleLabel('Hamstrings')).toBe('Isquiotibiales');
    expect(bodyPartLabel('upper legs')).toBe('Muslos');
    expect(equipmentLabel('leverage machine')).toBe('Máquina de palanca');
    expect(equipmentLabel('body weight')).toBe('Peso corporal');
  });

  it('lo que no está en el diccionario se muestra como vino, con la primera en mayúscula', () => {
    expect(muscleLabel('flux capacitor')).toBe('Flux capacitor');
  });
});

describe('nombre y pasos', () => {
  it('muestra el nombre que manda la API y el original solo si está traducido', () => {
    const translated = {
      name: 'Sentadilla completa con barra',
      originalName: 'barbell full squat',
    };
    expect(exerciseName(translated)).toBe('Sentadilla completa con barra');
    expect(originalName(translated)).toBe('Barbell full squat');
    expect(originalName({ name: 'weird move', originalName: null })).toBeNull();
  });

  it('quita el prefijo Step de los pasos', () => {
    expect(exerciseSteps({ instructions: ['Step:1 Do this.', 'Do that.'] })).toEqual([
      'Do this.',
      'Do that.',
    ]);
    expect(stripStepPrefix('Step:12 Subí.')).toBe('Subí.');
    expect(stripStepPrefix('Stepping forward')).toBe('Stepping forward');
  });
});

describe('ExerciseDetail', () => {
  afterEach(cleanup);

  const item: RoutineExercise = {
    id: 'r',
    order: 1,
    sets: 3,
    reps: '10',
    restSec: 60,
    weightKg: null,
    notes: null,
    exercise: {
      externalId: 'LEprlgG',
      name: 'Jalón al pecho en polea (rango completo)',
      originalName: 'cable lat pulldown full range of motion',
      gifUrl: null,
      targetMuscles: ['latissimus dorsi'],
      bodyParts: ['back'],
      equipments: ['cable'],
      secondaryMuscles: ['biceps', 'rear deltoids'],
      instructions: ['Sentate en la máquina.', 'Tirá del agarre.'],
    },
  };

  it('muestra el texto de la API y traduce las etiquetas', () => {
    render(<ExerciseDetail item={item} />);
    expect(screen.getByText('Músculo principal: Dorsal ancho')).toBeTruthy();
    expect(screen.getByText('Secundarios: Bíceps · Deltoides posteriores')).toBeTruthy();
    expect(screen.getByText('Equipo: Polea')).toBeTruthy();
    expect(screen.getByText('Sentate en la máquina.')).toBeTruthy();
  });
});
