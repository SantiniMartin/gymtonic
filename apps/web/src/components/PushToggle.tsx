'use client';

import { useCallback, useEffect, useState } from 'react';
import { describeApiError } from '@/lib/api';
import {
  currentSubscription,
  isPushSupported,
  PushError,
  subscribePush,
  unsubscribePush,
} from '@/lib/push';
import { cn } from '@/components/ui';

/** Interruptor de notificaciones push para este dispositivo. */
export function PushToggle() {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const ok = isPushSupported();
      setSupported(ok);
      if (!ok) return;
      currentSubscription()
        .then((sub) => {
          if (active) setEnabled(sub !== null);
        })
        .catch(() => {
          // Sin poder leer la suscripción, el interruptor queda apagado.
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const toggle = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (enabled) {
        await unsubscribePush();
        setEnabled(false);
      } else {
        await subscribePush();
        setEnabled(true);
      }
    } catch (err) {
      setError(
        err instanceof PushError
          ? err.message
          : describeApiError(err, 'No se pudo cambiar la configuración de notificaciones.'),
      );
    } finally {
      setBusy(false);
    }
  }, [enabled]);

  if (!supported) return null;

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-3">
        <span id="push-toggle-label" className="text-xs text-text-secondary">
          Notificaciones push en este dispositivo
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="push-toggle-label"
          disabled={busy}
          onClick={() => void toggle()}
          className={cn(
            'relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60',
            enabled ? 'border-accent bg-accent' : 'border-border-strong bg-surface-muted',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-0.5 left-0.5 size-4.5 rounded-full transition-transform',
              enabled ? 'translate-x-5 bg-accent-fg' : 'bg-text-muted',
            )}
          />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
