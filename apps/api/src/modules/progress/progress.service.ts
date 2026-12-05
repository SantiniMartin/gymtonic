import { ageAt } from '../../lib/body-metrics.js';
import { HttpError } from '../../lib/http-error.js';
import {
  CreateProgressEntryDto,
  ListProgressQueryDto,
  ProfileResponseDto,
  ProgressEntryResponseDto,
  UpdateProfileDto,
  UpdateProgressEntryDto,
} from './progress.dto.js';
import { progressRepository } from './progress.repository.js';

export class ProgressService {
  async list(memberId: string, query: ListProgressQueryDto): Promise<ProgressEntryResponseDto[]> {
    const entries = await progressRepository.findByMember({
      memberId,
      from: query.from,
      to: query.to,
    });
    return entries.map(ProgressEntryResponseDto.fromEntity);
  }

  async create(memberId: string, dto: CreateProgressEntryDto): Promise<ProgressEntryResponseDto> {
    const profile = await progressRepository.findProfile(memberId);
    if (!profile) throw HttpError.notFound('Perfil de alumno no encontrado');

    // La edad se guarda como dato fijo: la que tenía el alumno en la fecha del registro.
    const entry = await progressRepository.create(memberId, {
      date: dto.date,
      weightKg: dto.weightKg,
      heightCm: dto.heightCm,
      age: ageAt(profile.birthDate, dto.date),
      notes: dto.notes,
    });
    return ProgressEntryResponseDto.fromEntity(entry);
  }

  async update(
    memberId: string,
    id: string,
    dto: UpdateProgressEntryDto,
  ): Promise<ProgressEntryResponseDto> {
    // Un registro inexistente o de otro alumno responde igual: 404.
    const current = await progressRepository.findOwned(id, memberId);
    if (!current) throw HttpError.notFound('Registro de progreso no encontrado');

    const profile = await progressRepository.findProfile(memberId);
    if (!profile) throw HttpError.notFound('Perfil de alumno no encontrado');

    // Si no viene una fecha nueva, el registro conserva la suya.
    const date = dto.date ?? current.date;
    const entry = await progressRepository.update(id, {
      ...(dto.date && { date: dto.date }),
      weightKg: dto.weightKg,
      heightCm: dto.heightCm,
      age: ageAt(profile.birthDate, date),
      notes: dto.notes,
    });
    return ProgressEntryResponseDto.fromEntity(entry);
  }

  async delete(memberId: string, id: string): Promise<void> {
    const current = await progressRepository.findOwned(id, memberId);
    if (!current) throw HttpError.notFound('Registro de progreso no encontrado');

    await progressRepository.delete(id);
  }

  async updateProfile(memberId: string, dto: UpdateProfileDto): Promise<ProfileResponseDto> {
    const profile = await progressRepository.findProfile(memberId);
    if (!profile) throw HttpError.notFound('Perfil de alumno no encontrado');

    const updated = await progressRepository.updateBirthDate(memberId, dto.birthDate);
    return ProfileResponseDto.fromBirthDate(updated.birthDate);
  }
}

export const progressService = new ProgressService();
