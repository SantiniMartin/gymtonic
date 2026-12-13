import { env } from '../../config/env.js';
import { HttpError } from '../../lib/http-error.js';
import type { PaginatedResponseDto } from '../../lib/pagination.js';
import {
  ListStudentsQueryDto,
  StudentDetailDto,
  StudentListItemDto,
} from './trainer-students.dto.js';
import { trainerStudentRepository } from './trainer-students.repository.js';

export class TrainerStudentService {
  async list(
    trainerId: string,
    query: ListStudentsQueryDto,
  ): Promise<PaginatedResponseDto<StudentListItemDto>> {
    const { pagination, search } = query;

    const { items, total } = await trainerStudentRepository.findStudents({
      trainerId,
      search,
      skip: pagination.skip,
      take: pagination.pageSize,
    });

    return {
      items: items.map(StudentListItemDto.fromEntity),
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    };
  }

  async getById(trainerId: string, studentId: string): Promise<StudentDetailDto> {
    // Un alumno inexistente, eliminado o de otro entrenador responde igual: 404.
    const student = await trainerStudentRepository.findStudentDetail(trainerId, studentId);
    if (!student) throw HttpError.notFound('Alumno no encontrado');

    return StudentDetailDto.fromEntity(student, env.GYM_TIMEZONE);
  }
}

export const trainerStudentService = new TrainerStudentService();
