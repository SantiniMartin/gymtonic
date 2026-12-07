import { beforeEach, describe, expect, it, vi } from 'vitest';
import { auditService } from '../../../../src/modules/audit/audit.service.js';
import { CreatePriceDto } from '../../../../src/modules/prices/prices.dto.js';
import { priceRepository } from '../../../../src/modules/prices/prices.repository.js';
import { priceService } from '../../../../src/modules/prices/prices.service.js';

// Reemplazamos el repository y la auditoría: el servicio se prueba sin base de datos.
vi.mock('../../../../src/modules/prices/prices.repository.js', () => ({
  priceRepository: { findAll: vi.fn(), findCurrent: vi.fn(), create: vi.fn() },
}));
vi.mock('../../../../src/modules/audit/audit.service.js', () => ({
  auditService: { log: vi.fn() },
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';

const price = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  amount: { toNumber: () => 25000 },
  validFrom: new Date('2999-01-01T00:00:00.000Z'),
  createdById: ADMIN_ID,
  createdAt: new Date('2026-12-04T12:00:00.000Z'),
};

describe('PriceService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('create guarda el precio, lo audita y devuelve el DTO', async () => {
    vi.mocked(priceRepository.create).mockResolvedValue(price as never);
    const dto = CreatePriceDto.fromBody({ amount: 25000, validFrom: '2999-01-01' });

    const result = await priceService.create(ADMIN_ID, dto);

    expect(priceRepository.create).toHaveBeenCalledWith({
      amount: 25000,
      validFrom: dto.validFrom,
      createdById: ADMIN_ID,
    });
    expect(auditService.log).toHaveBeenCalledWith(
      ADMIN_ID,
      'MEMBERSHIP_PRICE_CREATED',
      'MembershipPrice',
      price.id,
      { before: null, after: { amount: 25000, validFrom: '2999-01-01' } },
    );
    expect(result).toEqual({
      id: price.id,
      amount: 25000,
      validFrom: '2999-01-01',
      createdAt: '2026-12-04T12:00:00.000Z',
    });
  });

  it('create rechaza una fecha pasada y no guarda ni audita nada', async () => {
    const dto = CreatePriceDto.fromBody({ amount: 25000, validFrom: '2000-01-01' });

    await expect(priceService.create(ADMIN_ID, dto)).rejects.toMatchObject({ status: 400 });
    expect(priceRepository.create).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('getCurrentPrice consulta el precio vigente a la fecha pedida', async () => {
    vi.mocked(priceRepository.findCurrent).mockResolvedValue(price as never);
    const date = new Date('2026-12-10T00:00:00.000Z');

    const result = await priceService.getCurrentPrice(date);

    expect(priceRepository.findCurrent).toHaveBeenCalledWith(date);
    expect(result.amount).toBe(25000);
  });

  it('getCurrentPrice lanza 404 si no hay ningún precio vigente', async () => {
    vi.mocked(priceRepository.findCurrent).mockResolvedValue(null);

    await expect(priceService.getCurrentPrice()).rejects.toMatchObject({ status: 404 });
  });

  it('list convierte cada precio a DTO', async () => {
    vi.mocked(priceRepository.findAll).mockResolvedValue([price] as never);

    const result = await priceService.list();

    expect(result).toHaveLength(1);
    expect(result[0]?.validFrom).toBe('2999-01-01');
  });
});
