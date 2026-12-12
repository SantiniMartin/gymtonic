import type { Request, Response } from 'express';
import {
  ChangeRoleDto,
  ChangeStatusDto,
  CreateUserDto,
  DeleteUserQueryDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserIdParamsDto,
} from './users.dto.js';
import { userService } from './users.service.js';

/**
 * Controller: traduce HTTP ↔ servicio.
 * `req.user` siempre existe acá porque el router aplica `requireAuth` antes.
 */
export class UserController {
  list = async (req: Request, res: Response) => {
    const query = ListUsersQueryDto.fromQuery(req.query);
    res.json(await userService.list(query));
  };

  getById = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    res.json(await userService.getById(id));
  };

  create = async (req: Request, res: Response) => {
    const dto = CreateUserDto.fromBody(req.body);
    res.status(201).json(await userService.create(req.user!.id, dto));
  };

  update = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = UpdateUserDto.fromBody(req.body);
    res.json(await userService.update(req.user!.id, id, dto));
  };

  changeRole = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = ChangeRoleDto.fromBody(req.body);
    res.json(await userService.changeRole(req.user!.id, id, dto));
  };

  changeStatus = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = ChangeStatusDto.fromBody(req.body);
    res.json(await userService.changeStatus(req.user!.id, id, dto));
  };

  remove = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const { reassignStudentsTo } = DeleteUserQueryDto.fromQuery(req.query);
    await userService.remove(req.user!.id, id, reassignStudentsTo);
    res.status(204).send();
  };
}

export const userController = new UserController();
