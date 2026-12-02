import type { Request, Response } from 'express';
import { ListStudentsQueryDto, StudentIdParamsDto } from './trainer-students.dto.js';
import { trainerStudentService } from './trainer-students.service.js';

export class TrainerStudentController {
  list = async (req: Request, res: Response) => {
    const query = ListStudentsQueryDto.fromQuery(req.query);
    const result = await trainerStudentService.list(req.user!.id, query);
    res.json(result);
  };

  getById = async (req: Request, res: Response) => {
    const { id } = StudentIdParamsDto.fromParams(req.params);
    const student = await trainerStudentService.getById(req.user!.id, id);
    res.json(student);
  };
}

export const trainerStudentController = new TrainerStudentController();
