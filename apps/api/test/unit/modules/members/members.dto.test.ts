import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ChangeTrainerDto,
  CompleteOnboardingDto,
  OnboardingStatusResponseDto,
} from '../../../../src/modules/members/members.dto.js';
import type { TrainerWithProfile } from '../../../../src/modules/trainers/trainers.dto.js';

const VALID_TRAINER_ID = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

describe('ChangeTrainerDto', () => {
  it('acepta un trainerId UUID', () => {
    expect(ChangeTrainerDto.fromBody({ trainerId: VALID_TRAINER_ID }).trainerId).toBe(
      VALID_TRAINER_ID,
    );
  });

  it.each([{}, { trainerId: '123' }, { trainerId: 5 }, undefined, null])(
    'rechaza un body inválido: %j',
    (body) => {
      expect(() => ChangeTrainerDto.fromBody(body)).toThrow(HttpError);
    },
  );
});

describe('CompleteOnboardingDto', () => {
  it('acepta trainerId y lista válida de horarios', () => {
    const dto = CompleteOnboardingDto.fromBody({
      trainerId: VALID_TRAINER_ID,
      schedules: [
        { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
        { dayOfWeek: 3, startTime: '18:00', endTime: '19:30' },
      ],
    });

    expect(dto.trainerId).toBe(VALID_TRAINER_ID);
    expect(dto.schedules).toEqual([
      { dayOfWeek: 1, startTime: '08:00', endTime: '09:30' },
      { dayOfWeek: 3, startTime: '18:00', endTime: '19:30' },
    ]);
  });

  it('acumula todos los errores cuando trainerId y schedules faltan o son inválidos', () => {
    try {
      CompleteOnboardingDto.fromBody({ trainerId: 'invalido', schedules: [] });
      expect.fail('debería lanzar');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toEqual([
        'trainerId: debe ser un UUID válido',
        'schedules: debe incluir al menos un horario',
      ]);
    }
  });

  it('valida cada horario de la lista y reporta el índice en los errores', () => {
    try {
      CompleteOnboardingDto.fromBody({
        trainerId: VALID_TRAINER_ID,
        schedules: [
          { dayOfWeek: 1, startTime: '10:00', endTime: '09:00' },
          { dayOfWeek: 8, startTime: 'mal', endTime: '11:00' },
        ],
      });
      expect.fail('debería lanzar');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toEqual([
        'schedules[0].endTime: debe ser posterior a startTime',
        'schedules[1].dayOfWeek: debe ser un número entero del 0 (domingo) al 6 (sábado)',
        'schedules[1].startTime: formato HH:mm',
      ]);
    }
  });
});

describe('OnboardingStatusResponseDto', () => {
  it('mapea el estado de onboarding sin exponer datos sensibles', () => {
    const trainer = {
      id: VALID_TRAINER_ID,
      email: 'laura@gymtonic.local',
      passwordHash: 'secreto',
      firstName: 'Laura',
      lastName: 'Gómez',
      trainerProfile: {
        specialty: 'Fuerza',
        bio: null,
        availability: [{ dayOfWeek: 1, startTime: '07:00', endTime: '13:00' }],
      },
    } as unknown as TrainerWithProfile;

    const schedules = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        memberId: 'member-1',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '09:30',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    const dto = OnboardingStatusResponseDto.fromData(true, trainer, schedules);

    expect(dto).toEqual({
      onboardingCompleted: true,
      trainer: {
        id: VALID_TRAINER_ID,
        fullName: 'Laura Gómez',
        specialty: 'Fuerza',
        bio: null,
        availability: [{ dayOfWeek: 1, startTime: '07:00', endTime: '13:00' }],
      },
      schedules: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          dayOfWeek: 1,
          startTime: '08:00',
          endTime: '09:30',
        },
      ],
    });
  });

  it('devuelve trainer null y lista vacía cuando el alumno aún no hizo onboarding', () => {
    const dto = OnboardingStatusResponseDto.fromData(false, null, []);
    expect(dto).toEqual({
      onboardingCompleted: false,
      trainer: null,
      schedules: [],
    });
  });
});
