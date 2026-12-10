import type { Request, Response } from 'express';
import { ReportParamsDto, ReportQueryDto, reportFileName } from './reports.dto.js';
import { reportService } from './reports.service.js';

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export class ReportController {
  download = async (req: Request, res: Response) => {
    const { type } = ReportParamsDto.fromParams(req.params);
    const query = ReportQueryDto.fromQuery(req.query);

    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${reportFileName(type, query)}"`);
    res.setHeader('Cache-Control', 'private, no-store');

    await reportService.writeReport(type, query, res);
  };
}

export const reportController = new ReportController();
