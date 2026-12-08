import type { Request, Response } from 'express';
import { ListAuditLogsQueryDto } from './audit.dto.js';
import { auditService } from './audit.service.js';

/**
 * Controller de auditoría: traduce HTTP ↔ servicio.
 * Solo expone el listado; el registro (`auditService.log`) lo llaman los demás módulos.
 */
export class AuditController {
  list = async (req: Request, res: Response) => {
    const query = ListAuditLogsQueryDto.fromQuery(req.query);
    const result = await auditService.list(query);
    res.json(result);
  };
}

export const auditController = new AuditController();
