import { AccessResult } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import {
  ListAccessLogsQueryDto,
  ScanQrDto,
} from '../../../../src/modules/access/access.dto.js';

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';

describe('ScanQrDto', () => {
  it('normaliza el token del QR', () => {
    expect(ScanQrDto.fromBody({ token: '  jwt.token.valido  ' }).token).toBe('jwt.token.valido');
  });

  it('rechaza token vacío o ausente', () => {
    expect(() => ScanQrDto.fromBody({})).toThrow(HttpError);
    expect(() => ScanQrDto.fromBody({ token: '   ' })).toThrow(HttpError);
  });
});

describe('ListAccessLogsQueryDto', () => {
  it('acepta query vacía y parsea filtros válidos', () => {
    const empty = ListAccessLogsQueryDto.fromQuery({});
    expect(empty.result).toBeUndefined();
    expect(empty.pagination.page).toBe(1);

    const full = ListAccessLogsQueryDto.fromQuery({
      from: '2026-12-01',
      to: '2026-12-07',
      result: AccessResult.DENIED,
      memberId: MEMBER_ID,
      page: '2',
      pageSize: '15',
    });
    expect(full.from).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(full.to).toEqual(new Date('2026-12-07T00:00:00.000Z'));
    expect(full.result).toBe(AccessResult.DENIED);
    expect(full.memberId).toBe(MEMBER_ID);
    expect(full.pagination.page).toBe(2);
    expect(full.pagination.pageSize).toBe(15);
  });

  it('junta todos los errores cuando los filtros son inválidos', () => {
    try {
      ListAccessLogsQueryDto.fromQuery({
        from: '2026-12-10',
        to: '2026-12-01',
        result: 'OTRO',
        memberId: 'malo',
        page: '0',
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(4);
    }
  });
});
