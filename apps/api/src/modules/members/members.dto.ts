import { HttpError } from '../../lib/http-error.js';
import { isUuid } from '../../lib/validators.js';

/** PUT /api/me/trainer  →  { "trainerId": "<uuid>" } */
export class ChangeTrainerDto {
  constructor(public readonly trainerId: string) {}

  static fromBody(body: unknown): ChangeTrainerDto {
    const trainerId = (body as Record<string, unknown> | undefined)?.trainerId;
    if (!isUuid(trainerId)) throw HttpError.validation(['trainerId: debe ser un UUID válido']);
    return new ChangeTrainerDto(trainerId);
  }
}