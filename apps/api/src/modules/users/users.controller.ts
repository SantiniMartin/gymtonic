import type { Request, Response } from 'express';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UpdateUserRoleDto,
  UpdateUserStatusDto,
  UserIdParamsDto,
} from './users.dto.js';
import { userService } from './users.service.js';

export class UserController {
  list = async (req: Request, res: Response) => {
    const query = ListUsersQueryDto.fromQuery(req.query);
    const result = await userService.list(query);
    res.json(result);
  };

  getById = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const user = await userService.getById(id);
    res.json(user);
  };

  create = async (req: Request, res: Response) => {
    const dto = CreateUserDto.fromBody(req.body);
    const user = await userService.create(dto, req.user!.id);
    res.status(201).json(user);
  };

  update = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = UpdateUserDto.fromBody(req.body);
    const user = await userService.update(id, dto, req.user!.id);
    res.json(user);
  };

  updateStatus = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = UpdateUserStatusDto.fromBody(req.body);
    const user = await userService.updateStatus(id, dto, req.user!.id);
    res.json(user);
  };

  updateRole = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    const dto = UpdateUserRoleDto.fromBody(req.body);
    const user = await userService.updateRole(id, dto, req.user!.id);
    res.json(user);
  };

  delete = async (req: Request, res: Response) => {
    const { id } = UserIdParamsDto.fromParams(req.params);
    await userService.delete(id, req.user!.id);
    res.status(204).send();
  };
}

export const userController = new UserController();
