import { describe, expect, it } from 'vitest';
import {
  ChangeRoleDto,
  ChangeStatusDto,
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
} from '../../../../src/modules/users/users.dto.js';

const validUser = {
  email: '  Ana.Lopez@Gym.com ',
  password: 'secreta123',
  firstName: ' Ana ',
  lastName: 'López',
};

describe('ListUsersQueryDto', () => {
  it('acepta filtros válidos y trata los vacíos como "sin filtro"', () => {
    const dto = ListUsersQueryDto.fromQuery({ role: 'TRAINER', status: '', search: '  juan ' });
    expect(dto.role).toBe('TRAINER');
    expect(dto.status).toBeUndefined();
    expect(dto.search).toBe('juan');
    expect(dto.pagination.page).toBe(1);
  });

  it('rechaza rol y estado inexistentes juntando los dos errores', () => {
    expect(() => ListUsersQueryDto.fromQuery({ role: 'BOSS', status: 'BANNED' })).toThrow(
      expect.objectContaining({
        status: 400,
        details: expect.arrayContaining([
          expect.stringContaining('role'),
          expect.stringContaining('status'),
        ]),
      }),
    );
  });
});

describe('CreateUserDto', () => {
  it('normaliza email y nombres, y usa MEMBER como rol por defecto', () => {
    const dto = CreateUserDto.fromBody(validUser);
    expect(dto).toMatchObject({
      email: 'ana.lopez@gym.com',
      firstName: 'Ana',
      role: 'MEMBER',
      phone: null,
    });
  });

  it('junta todos los errores', () => {
    try {
      CreateUserDto.fromBody({ email: 'no-es-email', password: '123', role: 'BOSS' });
      expect.unreachable();
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.details).toHaveLength(5); // email, firstName, lastName, password, role
    }
  });

  it('no recorta la contraseña', () => {
    expect(CreateUserDto.fromBody({ ...validUser, password: ' con espacios ' }).password).toBe(
      ' con espacios ',
    );
  });
});

describe('UpdateUserDto', () => {
  it('convierte un teléfono vacío en null', () => {
    expect(UpdateUserDto.fromBody({ ...validUser, phone: '  ' }).phone).toBeNull();
  });

  it('rechaza un teléfono que no es texto', () => {
    expect(() => UpdateUserDto.fromBody({ ...validUser, phone: 123 })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });
});

describe('ChangeRoleDto y ChangeStatusDto', () => {
  it('reassignStudentsTo es opcional pero, si viene, debe ser UUID', () => {
    expect(ChangeRoleDto.fromBody({ role: 'MEMBER' }).reassignStudentsTo).toBeNull();
    expect(() => ChangeRoleDto.fromBody({ role: 'MEMBER', reassignStudentsTo: 'x' })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('rechaza estados inválidos', () => {
    expect(ChangeStatusDto.fromBody({ status: 'INACTIVE' }).status).toBe('INACTIVE');
    expect(() => ChangeStatusDto.fromBody({ status: 'BANNED' })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });
});
