import { HttpError } from '../../lib/http-error.js';
import { auditService } from '../audit/audit.service.js';
import { CreatePriceDto, PriceResponseDto } from './prices.dto.js';
import { priceRepository } from './prices.repository.js';

export class PriceService {
  async list(): Promise<PriceResponseDto[]> {
    const prices = await priceRepository.findAll();
    return prices.map(PriceResponseDto.fromEntity);
  }

  /** Precio vigente a `date` (hoy por defecto). Lo usa también la generación de cuotas (#18). */
  async getCurrentPrice(date: Date = new Date()): Promise<PriceResponseDto> {
    const price = await priceRepository.findCurrent(date);
    if (!price) throw HttpError.notFound('No hay un precio de mensualidad vigente');
    return PriceResponseDto.fromEntity(price);
  }

  /** Agrega un precio nuevo. Los precios existentes nunca se modifican. */
  async create(actorId: string, dto: CreatePriceDto): Promise<PriceResponseDto> {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (dto.validFrom < today) {
      throw HttpError.badRequest('validFrom no puede ser una fecha pasada');
    }

    const price = await priceRepository.create({
      amount: dto.amount,
      validFrom: dto.validFrom,
      createdById: actorId,
    });

    await auditService.log(actorId, 'MEMBERSHIP_PRICE_CREATED', 'MembershipPrice', price.id, {
      before: null,
      after: { amount: dto.amount, validFrom: dto.validFrom.toISOString().slice(0, 10) },
    });

    return PriceResponseDto.fromEntity(price);
  }
}

export const priceService = new PriceService();
