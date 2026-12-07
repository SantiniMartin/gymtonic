import type { Request, Response } from 'express';
import { ListAccessLogsQueryDto, ScanQrDto } from './access.dto.js';
import { accessService } from './access.service.js';

export class AccessController {
  scan = async (req: Request, res: Response) => {
    const dto = ScanQrDto.fromBody(req.body);
    const result = await accessService.scan(dto);
    res.json(result);
  };

  listLogs = async (req: Request, res: Response) => {
    const query = ListAccessLogsQueryDto.fromQuery(req.query);
    const logs = await accessService.listLogs(query);
    res.json(logs);
  };
}

export const accessController = new AccessController();
