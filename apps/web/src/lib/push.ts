/** Suscripción del dispositivo a las notificaciones Web Push (VAPID). */
import { api, ApiError } from './api';

/** Error con un mensaje listo para mostrar en la interfaz. */
export class PushError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PushError';
  }
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** La clave VAPID viene en base64 URL-safe y el navegador la pide como bytes. */
function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Registra el Service Worker si hace falta (es idempotente) y espera a que esté activo. */
async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

/** Suscripción actual de este dispositivo, o `null` si no hay. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  return (await registration()).pushManager.getSubscription();
}

export async function subscribePush(): Promise<void> {
  if (!isPushSupported()) throw new PushError('Este navegador no admite notificaciones push.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new PushError(
      'Las notificaciones están bloqueadas. Habilitalas desde los permisos del sitio en tu navegador.',
    );
  }

  let publicKey: string;
  try {
    ({ publicKey } = await api<{ publicKey: string }>('/push/vapid-public-key', { auth: false }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 503) {
      throw new PushError('Las notificaciones push todavía no están configuradas en el servidor.');
    }
    throw err;
  }

  const reg = await registration();
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(publicKey),
    }));

  const { endpoint, keys } = subscription.toJSON();
  try {
    await api('/push/subscribe', { method: 'POST', json: { endpoint, keys } });
  } catch (err) {
    // Si el servidor no la guardó, se deshace la suscripción local para no quedar a medias.
    await subscription.unsubscribe();
    throw err;
  }
}

export async function unsubscribePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await api('/push/subscribe', { method: 'DELETE', json: { endpoint: subscription.endpoint } });
  await subscription.unsubscribe();
}
