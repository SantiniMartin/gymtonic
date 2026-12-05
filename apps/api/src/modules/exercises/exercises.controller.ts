import type { Request, Response } from 'express';
import { ExerciseExternalIdParamsDto, ListExercisesQueryDto } from './exercises.dto.js';
import { exerciseService } from './exercises.service.js';

export class ExerciseController {
  list = async (req: Request, res: Response) => {
    const query = ListExercisesQueryDto.fromQuery(req.query);
    const result = await exerciseService.list(query);
    res.json(result);
  };

  getFilters = async (_req: Request, res: Response) => {
    const filters = await exerciseService.getFilters();
    res.json(filters);
  };

  getById = async (req: Request, res: Response) => {
    const { externalId } = ExerciseExternalIdParamsDto.fromParams(req.params);
    const exercise = await exerciseService.getById(externalId);
    res.json(exercise);
  };
}

export const exerciseController = new ExerciseController();
