import type { Request, Response } from 'express';
import { CACHE_CONTROL, sendCachedJson } from '../../lib/http-cache.js';
import { ExerciseExternalIdParamsDto, ListExercisesQueryDto } from './exercises.dto.js';
import { exerciseService } from './exercises.service.js';

export class ExerciseController {
  list = async (req: Request, res: Response) => {
    const query = ListExercisesQueryDto.fromQuery(req.query);
    const result = await exerciseService.list(query);
    sendCachedJson(req, res, result, CACHE_CONTROL.EXERCISES);
  };

  getFilters = async (req: Request, res: Response) => {
    const filters = await exerciseService.getFilters();
    sendCachedJson(req, res, filters, CACHE_CONTROL.EXERCISES);
  };

  getById = async (req: Request, res: Response) => {
    const { externalId } = ExerciseExternalIdParamsDto.fromParams(req.params);
    const exercise = await exerciseService.getById(externalId);
    sendCachedJson(req, res, exercise, CACHE_CONTROL.EXERCISES);
  };
}

export const exerciseController = new ExerciseController();
