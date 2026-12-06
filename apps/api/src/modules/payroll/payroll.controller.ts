import type { Request, Response } from 'express';
import { SalaryQueryDto } from './payroll.dto.js';
import { payrollService } from './payroll.service.js';

export class PayrollController {
  getSalary = async (req: Request, res: Response) => {
    const { period } = SalaryQueryDto.fromQuery(req.query);
    const salary = await payrollService.getSalary(req.user!.id, period);
    res.json(salary);
  };

  listPayrolls = async (req: Request, res: Response) => {
    const payrolls = await payrollService.listPayrolls(req.user!.id);
    res.json(payrolls);
  };
}

export const payrollController = new PayrollController();
