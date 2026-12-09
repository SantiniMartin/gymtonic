import crypto from 'node:crypto';
import { NotificationType, type Notification, type Role } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app.js';
import { signAccessToken } from '../../../../src/lib/jwt.js';

const store = new Map<string, Notification>();

// Reemplazamos el repository con una base en memoria: acá se prueban rutas, DTOs y reglas.
vi.mock('../../../../src/modules/notifications/notifications.repository.js', () => ({
  notificationRepository: {
    findInAppByUser: vi.fn(async (userId: string, unreadOnly: boolean) =>
      [...store.values()]
        .filter(
          (n) =>
            n.userId === userId && n.channel === 'IN_APP' && (!unreadOnly || n.readAt === null),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    ),
    markAsRead: vi.fn(async (userId: string, id: string) => {
      const found = store.get(id);
      if (!found || found.userId !== userId || found.channel !== 'IN_APP') return null;
      if (found.readAt) return found;
      const updated = { ...found, readAt: new Date('2026-12-09T12:00:00.000Z') };
      store.set(id, updated);
      return updated;
    }),
    markAllAsRead: vi.fn(async (userId: string) => {
      let count = 0;
      for (const [id, n] of store.entries()) {
        if (n.userId === userId && n.channel === 'IN_APP' && n.readAt === null) {
          store.set(id, { ...n, readAt: new Date('2026-12-09T12:00:00.000Z') });
          count += 1;
        }
      }
      return count;
    }),
  },
}));

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

function bearer(userId = USER_A, role: Role = 'MEMBER'): string {
  return `Bearer ${signAccessToken({ id: userId, role })}`;
}

function seed(overrides: Partial<Notification> = {}): Notification {
  const notification: Notification = {
    id: crypto.randomUUID(),
    userId: USER_A,
    type: NotificationType.DEBT_ONE,
    channel: 'IN_APP',
    title: 'Tenés una cuota pendiente',
    body: 'Adeudás 1 cuota.',
    dedupeKey: null,
    readAt: null,
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
    ...overrides,
  };
  store.set(notification.id, notification);
  return notification;
}

const app = createApp();

beforeEach(() => {
  store.clear();
});

describe('Notificaciones (integración con supertest)', () => {
  describe('autenticación', () => {
    it('los tres endpoints devuelven 401 sin token', async () => {
      const id = crypto.randomUUID();

      expect((await request(app).get('/api/notifications')).status).toBe(401);
      expect((await request(app).patch(`/api/notifications/${id}/read`)).status).toBe(401);
      expect((await request(app).patch('/api/notifications/read-all')).status).toBe(401);
    });
  });

  describe('GET /api/notifications', () => {
    it('devuelve solo los avisos in-app del usuario, del más nuevo al más viejo', async () => {
      const older = seed({ createdAt: new Date('2026-12-01T12:00:00.000Z') });
      const newer = seed({ createdAt: new Date('2026-12-05T12:00:00.000Z') });
      seed({ userId: USER_B });
      seed({ channel: 'EMAIL' });

      const res = await request(app).get('/api/notifications').set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id)).toEqual([newer.id, older.id]);
      expect(res.body[0]).toEqual({
        id: newer.id,
        type: 'DEBT_ONE',
        title: 'Tenés una cuota pendiente',
        body: 'Adeudás 1 cuota.',
        readAt: null,
        createdAt: '2026-12-05T12:00:00.000Z',
      });
    });

    it('con ?unread=true devuelve solo los no leídos', async () => {
      const unread = seed();
      seed({ readAt: new Date('2026-12-02T12:00:00.000Z') });

      const res = await request(app)
        .get('/api/notifications?unread=true')
        .set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id)).toEqual([unread.id]);
    });

    it('con ?unread=false devuelve también los leídos', async () => {
      seed();
      seed({ readAt: new Date('2026-12-02T12:00:00.000Z') });

      const res = await request(app)
        .get('/api/notifications?unread=false')
        .set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it('rechaza un valor inválido de unread con 400', async () => {
      const res = await request(app)
        .get('/api/notifications?unread=quizas')
        .set('Authorization', bearer());

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('devuelve una lista vacía si el usuario no tiene avisos', async () => {
      const res = await request(app).get('/api/notifications').set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });

  describe('PATCH /api/notifications/:id/read', () => {
    it('marca el aviso como leído y devuelve readAt', async () => {
      const notification = seed();

      const res = await request(app)
        .patch(`/api/notifications/${notification.id}/read`)
        .set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(notification.id);
      expect(res.body.readAt).toBe('2026-12-09T12:00:00.000Z');
    });

    it('si ya estaba leído, lo devuelve sin cambiar la fecha de lectura', async () => {
      const notification = seed({ readAt: new Date('2026-12-02T12:00:00.000Z') });

      const res = await request(app)
        .patch(`/api/notifications/${notification.id}/read`)
        .set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body.readAt).toBe('2026-12-02T12:00:00.000Z');
    });

    it('devuelve 404 si el aviso es de otro usuario y no lo modifica', async () => {
      const foreign = seed({ userId: USER_B });

      const res = await request(app)
        .patch(`/api/notifications/${foreign.id}/read`)
        .set('Authorization', bearer());

      expect(res.status).toBe(404);
      expect(store.get(foreign.id)!.readAt).toBeNull();
    });

    it('devuelve 404 si el aviso no existe', async () => {
      const res = await request(app)
        .patch(`/api/notifications/${crypto.randomUUID()}/read`)
        .set('Authorization', bearer());

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('rechaza un id que no es UUID con 400', async () => {
      const res = await request(app)
        .patch('/api/notifications/abc/read')
        .set('Authorization', bearer());

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /api/notifications/read-all', () => {
    it('marca como leídos todos los avisos pendientes del usuario y devuelve cuántos', async () => {
      const a = seed();
      const b = seed();
      const alreadyRead = seed({ readAt: new Date('2026-12-02T12:00:00.000Z') });

      const res = await request(app)
        .patch('/api/notifications/read-all')
        .set('Authorization', bearer());

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ updated: 2 });
      expect(store.get(a.id)!.readAt).not.toBeNull();
      expect(store.get(b.id)!.readAt).not.toBeNull();
      expect(store.get(alreadyRead.id)!.readAt).toEqual(new Date('2026-12-02T12:00:00.000Z'));
    });

    it('no toca los avisos de otros usuarios', async () => {
      const foreign = seed({ userId: USER_B });

      const res = await request(app)
        .patch('/api/notifications/read-all')
        .set('Authorization', bearer());

      expect(res.body).toEqual({ updated: 0 });
      expect(store.get(foreign.id)!.readAt).toBeNull();
    });
  });
});
