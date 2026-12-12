import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  bodyPartLabel,
  equipmentLabel,
  exerciseName,
  exerciseSteps,
  hasSpanishText,
  muscleLabel,
  stripStepPrefix,
} from '@/lib/exercise-i18n';
import { ExerciseDetail } from '@/components/routines/ExerciseDetail';
import type { RoutineExercise } from '@/lib/routines';

// IDs reales de ExerciseDB que usa el seed.
const SEED_IDS = [
  'EIeI8Vf',
  'LEprlgG',
  'qXTaZnJ',
  'wQ2c4XD',
  'znQUdHY',
  'slDvUAU',
  '3ZflifB',
  'VBAWRPG',
];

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

describe('ejercicios conocidos', () => {
  it('los 8 del seed tienen nombre y 6 pasos en español, sin prefijo Step', () => {
    for (const id of SEED_IDS) {
      expect(hasSpanishText(id)).toBe(true);
      const steps = exerciseSteps({ externalId: id, instructions: ['Step:1 English'] });
      expect(steps).toHaveLength(6);
      for (const step of steps) {
        expect(step).not.toMatch(/^step/i);
        expect(step.length).toBeGreaterThan(10);
      }
      expect(exerciseName({ externalId: id, name: 'english name' })).not.toBe('english name');
    }
  });

  it('nombre en español para un ejercicio traducido', () => {
    expect(exerciseName({ externalId: 'qXTaZnJ', name: 'barbell full squat' })).toBe(
      'Sentadilla completa con barra',
    );
  });

  it('un ejercicio desconocido conserva su nombre y pasos, sin el prefijo Step', () => {
    expect(exerciseName({ externalId: 'zzzzzzz', name: 'weird move' })).toBe('weird move');
    expect(exerciseName({ name: 'sin id' })).toBe('sin id');
    expect(
      exerciseSteps({
        externalId: 'zzzzzzz',
        instructions: ['Step:1 Do this.', 'Step:2 Do that.'],
      }),
    ).toEqual(['Do this.', 'Do that.']);
  });

  it('stripStepPrefix', () => {
    expect(stripStepPrefix('Step:12 Subí.')).toBe('Subí.');
    expect(stripStepPrefix('Stepping forward')).toBe('Stepping forward');
  });
});

describe('ExerciseDetail', () => {
  afterEach(cleanup);

  const item = (externalId: string): RoutineExercise => ({
    id: 'r',
    order: 1,
    sets: 3,
    reps: '10',
    restSec: 60,
    weightKg: null,
    notes: null,
    exercise: {
      externalId,
      name: 'cable lat pulldown full range of motion',
      gifUrl: null,
      targetMuscles: ['latissimus dorsi'],
      bodyParts: ['back'],
      equipments: ['cable'],
      secondaryMuscles: ['biceps', 'rear deltoids'],
      instructions: ['Step:1 Take a seat.', 'Step:2 Pull.'],
    },
  });

  it('muestra músculos, equipo y pasos en español para un ejercicio traducido', () => {
    render(<ExerciseDetail item={item('LEprlgG')} />);
    expect(screen.getByText('Músculo principal: Dorsal ancho')).toBeTruthy();
    expect(screen.getByText('Secundarios: Bíceps · Deltoides posteriores')).toBeTruthy();
    expect(screen.getByText('Equipo: Polea')).toBeTruthy();
    expect(
      screen.getByText('Sentate en la máquina de jalón con las rodillas bajo las almohadillas.'),
    ).toBeTruthy();
    expect(screen.queryByText(/Step:/)).toBeNull();
  });

  it('para un ejercicio sin traducción deja los pasos en inglés pero traduce las etiquetas', () => {
    render(<ExerciseDetail item={item('zzzzzzz')} />);
    expect(screen.getByText('Músculo principal: Dorsal ancho')).toBeTruthy();
    expect(screen.getByText('Take a seat.')).toBeTruthy();
    expect(screen.queryByText(/Step:/)).toBeNull();
  });
});
