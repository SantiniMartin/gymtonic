import type { Request, Response } from 'express';
import {
  CreateProgressEntryDto,
  ListProgressQueryDto,
  ProgressIdParamsDto,
  UpdateProfileDto,
  UpdateProgressEntryDto,
} from './progress.dto.js';
import { progressService } from './progress.service.js';

export class ProgressController {
  list = async (req: Request, res: Response) => {
    const query = ListProgressQueryDto.fromQuery(req.query);
    const entries = await progressService.list(req.user!.id, query);
    res.json(entries);
  };

  create = async (req: Request, res: Response) => {
    const dto = CreateProgressEntryDto.fromBody(req.body);
    const entry = await progressService.create(req.user!.id, dto);
    res.status(201).json(entry);
  };

  update = async (req: Request, res: Response) => {
    const { id } = ProgressIdParamsDto.fromParams(req.params);
    const dto = UpdateProgressEntryDto.fromBody(req.body);
    const entry = await progressService.update(req.user!.id, id, dto);
    res.json(entry);
  };

  delete = async (req: Request, res: Response) => {
    const { id } = ProgressIdParamsDto.fromParams(req.params);
    await progressService.delete(req.user!.id, id);
    res.status(204).send();
  };

  updateProfile = async (req: Request, res: Response) => {
    const dto = UpdateProfileDto.fromBody(req.body);
    const profile = await progressService.updateProfile(req.user!.id, dto);
    res.json(profile);
  };
}

export const progressController = new ProgressController();
