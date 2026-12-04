import type { Schedule } from '@prisma/client';
import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';
import { collectScheduleErrors, ScheduleResponseDto } from '../schedules/schedules.dto.js';
import type { ScheduleData } from '../schedules/schedules.repository.js';
import { TrainerResponseDto, type TrainerWithProfile } from '../trainers/trainers.dto.js';

// ───────────────────────── DTOs de entrada ─────────────────────────

/** PUT /api/me/trainer  →  { "trainerId": "<uuid>" } */
export class ChangeTrainerDto {
  constructor(public readonly trainerId: string) {}

  static fromBody(body: unknown): ChangeTrainerDto {
    const trainerId = (body as Record<string, unknown> | undefined)?.trainerId;
    if (!isUuid(trainerId)) throw HttpError.validation(['trainerId: debe ser un UUID válido']);
    return new ChangeTrainerDto(trainerId);
  }
}

/** POST /api/me/onboarding  →  { "trainerId": "<uuid>", "schedules": [...] } */
export class CompleteOnboardingDto {
  constructor(
    public readonly trainerId: string,
    public readonly schedules: ScheduleData[],
  ) {}

  static fromBody(body: any): CompleteOnboardingDto {
    const errors: string[] = [];

    if (!isUuid(body?.trainerId)) {
      errors.push('trainerId: debe ser un UUID válido');
    }

    const rawSchedules = body?.schedules;
    if (!Array.isArray(rawSchedules) || rawSchedules.length === 0) {
      errors.push('schedules: debe incluir al menos un horario');
    } else {
      rawSchedules.forEach((item, index) => {
        errors.push(...collectScheduleErrors(item, `schedules[${index}].`));
      });
    }

    if (errors.length > 0) throw HttpError.validation(errors);

    const schedules: ScheduleData[] = rawSchedules.map((item: ScheduleData) => ({
      dayOfWeek: item.dayOfWeek,
      startTime: item.startTime,
      endTime: item.endTime,
    }));

    return new CompleteOnboardingDto(body.trainerId, schedules);
  }
}

// ───────────────────────── DTOs de salida ──────────────────────────

/** Respuesta de GET /api/me/onboarding y POST /api/me/onboarding. */
export class OnboardingStatusResponseDto {
  constructor(
    public readonly onboardingCompleted: boolean,
    public readonly trainer: TrainerResponseDto | null,
    public readonly schedules: ScheduleResponseDto[],
  ) {}

  static fromData(
    onboardingCompleted: boolean,
    trainer: TrainerWithProfile | null,
    schedules: Schedule[],
  ): OnboardingStatusResponseDto {
    return new OnboardingStatusResponseDto(
      onboardingCompleted,
      trainer ? TrainerResponseDto.fromEntity(trainer) : null,
      schedules.map(ScheduleResponseDto.fromEntity),
    );
  }
}
