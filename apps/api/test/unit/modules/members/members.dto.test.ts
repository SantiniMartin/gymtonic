import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { ChangeTrainerDto } from '../../../../src/modules/members/members.dto.js';

describe('ChangeTrainerDto', () => {
  it('acepta un trainerId UUID', () => {
    const id = '3f1c2b8e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
    expect(ChangeTrainerDto.fromBody({ trainerId: id }).trainerId).toBe(id);
  });

  it.each([{}, { trainerId: '123' }, { trainerId: 5 }, undefined, null])(
    'rechaza un body inválido: %j',
    (body) => {
      expect(() => ChangeTrainerDto.fromBody(body)).toThrow(HttpError);
    },
  );
});
