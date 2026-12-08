import { HttpError } from '../../lib/http-error.js';
import { getVapidConfig } from '../../lib/web-push.js';
import {
  PushSubscriptionResponseDto,
  VapidPublicKeyResponseDto,
  type SubscribePushDto,
  type UnsubscribePushDto,
} from './push.dto.js';
import { pushRepository, type PushRepository } from './push.repository.js';

export class PushService {
  constructor(private readonly repo: PushRepository = pushRepository) {}

  getVapidPublicKey(): VapidPublicKeyResponseDto {
    const config = getVapidConfig();
    if (!config) {
      throw HttpError.serviceUnavailable('Las notificaciones Web Push no están configuradas');
    }
    return new VapidPublicKeyResponseDto(config.publicKey);
  }

  async subscribe(userId: string, dto: SubscribePushDto): Promise<PushSubscriptionResponseDto> {
    const saved = await this.repo.upsertSubscription({
      userId,
      endpoint: dto.endpoint,
      keys: dto.keys,
    });
    return PushSubscriptionResponseDto.fromEntity(saved);
  }

  async unsubscribe(userId: string, dto: UnsubscribePushDto): Promise<void> {
    await this.repo.deleteByUserAndEndpoint(userId, dto.endpoint);
  }
}

export const pushService = new PushService();
