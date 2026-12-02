import { HttpError } from '../../lib/http-error.js';
import { CreateScheduleDto, ScheduleResponseDto, UpdateScheduleDto } from './schedules.dto.js';
import { scheduleRepository } from './schedules.repository.js';

export class ScheduleService {
  async listMine(memberId: string): Promise<ScheduleResponseDto[]> {
    const schedules = await scheduleRepository.findByMember(memberId);
    return schedules.map(ScheduleResponseDto.fromEntity);
  }

  async create(memberId: string, dto: CreateScheduleDto): Promise<ScheduleResponseDto> {
    const overlap = await scheduleRepository.findOverlapping(memberId, dto);
    if (overlap) throw HttpError.conflict('El horario se superpone con otro del mismo día');

    const schedule = await scheduleRepository.create(memberId, dto);
    return ScheduleResponseDto.fromEntity(schedule);
  }

  async update(memberId: string, id: string, dto: UpdateScheduleDto): Promise<ScheduleResponseDto> {
    // Un horario inexistente o de otro alumno responde igual: 404.
    const current = await scheduleRepository.findOwned(id, memberId);
    if (!current) throw HttpError.notFound('Horario no encontrado');

    // Al editar, el horario no cuenta contra sí mismo.
    const overlap = await scheduleRepository.findOverlapping(memberId, dto, id);
    if (overlap) throw HttpError.conflict('El horario se superpone con otro del mismo día');

    const schedule = await scheduleRepository.update(id, dto);
    return ScheduleResponseDto.fromEntity(schedule);
  }

  async delete(memberId: string, id: string): Promise<void> {
    const current = await scheduleRepository.findOwned(id, memberId);
    if (!current) throw HttpError.notFound('Horario no encontrado');

    await scheduleRepository.delete(id);
  }
}

export const scheduleService = new ScheduleService();
