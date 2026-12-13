import type { Request, Response } from 'express';
import { MemberIdParamsDto } from './qr.dto.js';
import { qrService } from './qr.service.js';

export class QrController {
  /** GET /api/me/qr: token de corta duración que la PWA refresca. */
  issue = async (req: Request, res: Response) => {
    const qr = await qrService.issue(req.user!.id);
    // Cada token es único y de ~60 s: no tiene que quedar en ninguna caché.
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(qr);
  };

  /** POST /api/admin/members/:id/qr/rotate */
  rotate = async (req: Request, res: Response) => {
    const { id } = MemberIdParamsDto.fromParams(req.params);
    await qrService.rotate(id, req.user!.id);
    res.status(204).send();
  };
}

export const qrController = new QrController();
