import type { Request, Response } from 'express';
import { GeneratePayrollDto, PayrollIdParamsDto, SalaryQueryDto } from './payroll.dto.js';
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

  adminList = async (req: Request, res: Response) => {
    const { period } = SalaryQueryDto.fromQuery(req.query);
    const payrolls = await payrollService.listAdminPayrolls(period);
    res.json(payrolls);
  };

  adminGenerate = async (req: Request, res: Response) => {
    const { period } = GeneratePayrollDto.fromBody(req.body);
    const result = await payrollService.generateForPeriod(req.user!.id, period);
    res.status(201).json(result);
  };

  adminPay = async (req: Request, res: Response) => {
    const { id } = PayrollIdParamsDto.fromParams(req.params);
    const updated = await payrollService.payPayroll(req.user!.id, id);
    res.json(updated);
  };
}

export const payrollController = new PayrollController();
