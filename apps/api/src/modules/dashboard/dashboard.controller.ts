import type { Request, Response } from 'express';
import { DashboardQueryDto } from './dashboard.dto.js';
import { dashboardService } from './dashboard.service.js';

export class DashboardController {
  get = async (req: Request, res: Response) => {
    const query = DashboardQueryDto.fromQuery(req.query);
    res.json(await dashboardService.getDashboard(query));
  };
}

export const dashboardController = new DashboardController();
