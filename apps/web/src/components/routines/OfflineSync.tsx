'use client';

import { useEffect, useState } from 'react';
import { flushQueue, isOffline } from '@/lib/offline-checks';

/** Evento que avisa a las pantallas que la cola se sincronizó, para que recarguen sus datos. */
export const CHECKS_SYNCED_EVENT = 'gt:checks-synced';

/** Sincroniza los checks hechos sin conexión al abrir la app y cada vez que vuelve la red. */
export function OfflineSync() {
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Sin Service Worker la app funciona igual, solo que sin la rutina en caché.
      });
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function sync() {
      if (isOffline()) return;
      const { synced, discarded } = await flushQueue();
      if (!active || (synced === 0 && discarded === 0)) return;
      window.dispatchEvent(new Event(CHECKS_SYNCED_EVENT));
      setNotice(
        discarded > 0
          ? `Se sincronizaron ${synced} ejercicios. ${discarded} ya no existían en tu rutina.`
          : `Se sincronizaron ${synced} ejercicios hechos sin conexión.`,
      );
    }

    void sync();
    window.addEventListener('online', sync);
    return () => {
      active = false;
      window.removeEventListener('online', sync);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  return (
    <div
      role="status"
      className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-border-strong bg-surface-alt px-4 py-2.5 text-sm text-text shadow-lg lg:bottom-6"
    >
      {notice}
    </div>
  );
}
