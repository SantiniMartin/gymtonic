import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ListMembersPaymentStatusQueryDto,
  MemberAccountParamsDto,
} from '../../../../src/modules/billing/billing.dto.js';

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';

describe('ListMembersPaymentStatusQueryDto', () => {
  it('acepta query vacía con paginación por defecto', () => {
    const dto = ListMembersPaymentStatusQueryDto.fromQuery({});
    expect(dto.status).toBeUndefined();
    expect(dto.search).toBeUndefined();
    expect(dto.pagination.page).toBe(1);
  });

  it('parsea status, search y paginación correctamente', () => {
    const dto = ListMembersPaymentStatusQueryDto.fromQuery({
      status: 'DEBT_TWO_OR_MORE',
      search: '  carla  ',
      page: '2',
      pageSize: '10',
    });
    expect(dto.status).toBe('DEBT_TWO_OR_MORE');
    expect(dto.search).toBe('carla');
    expect(dto.pagination.page).toBe(2);
    expect(dto.pagination.pageSize).toBe(10);
  });

  it('junta errores cuando status y paginación son inválidos', () => {
    try {
      ListMembersPaymentStatusQueryDto.fromQuery({ status: 'OTRO', page: '0' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(2);
    }
  });
});

describe('MemberAccountParamsDto', () => {
  it('valida UUID de :id', () => {
    expect(MemberAccountParamsDto.fromParams({ id: MEMBER_ID }).id).toBe(MEMBER_ID);
    expect(() => MemberAccountParamsDto.fromParams({ id: 'no-uuid' })).toThrow(HttpError);
  });
});
