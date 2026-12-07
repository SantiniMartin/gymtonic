import { describe, expect, it } from 'vitest';
import { HttpError } from '../../../../src/lib/http-error.js';
import { CreatePriceDto } from '../../../../src/modules/prices/prices.dto.js';

describe('CreatePriceDto', () => {
  it('acepta un monto y una fecha válidos', () => {
    const dto = CreatePriceDto.fromBody({ amount: 25000.5, validFrom: '2026-12-15' });
    expect(dto.amount).toBe(25000.5);
    expect(dto.validFrom).toEqual(new Date('2026-12-15T00:00:00.000Z'));
  });

  it.each([0, -5, 'abc', 10.123, 1e12, null, undefined])('rechaza el monto %j', (amount) => {
    expect(() => CreatePriceDto.fromBody({ amount, validFrom: '2026-12-15' })).toThrow(HttpError);
  });

  it.each(['2026-13-45', '2026-02-30', '15/12/2026', '', 5, null, undefined])(
    'rechaza la fecha %j',
    (validFrom) => {
      expect(() => CreatePriceDto.fromBody({ amount: 1000, validFrom })).toThrow(HttpError);
    },
  );

  it('junta todos los errores', () => {
    try {
      CreatePriceDto.fromBody({});
      expect.fail('debería lanzar');
    } catch (err) {
      expect((err as HttpError).status).toBe(400);
      expect((err as HttpError).details).toHaveLength(2);
    }
  });

  it('rechaza un body que no es un objeto', () => {
    expect(() => CreatePriceDto.fromBody(undefined)).toThrow(HttpError);
  });
});
