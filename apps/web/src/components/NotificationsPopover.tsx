'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Bell } from 'lucide-react';
import { api, describeApiError } from '@/lib/api';
import {
  formatRelative,
  notificationTarget,
  unreadCount,
  unreadLabel,
  type AppNotification,
  type Role,
} from '@/lib/notifications';
import { cn } from '@/components/ui';
import { PushToggle } from '@/components/PushToggle';

/** Cada cuánto se consulta si hay avisos nuevos mientras la pantalla está abierta. */
export const NOTIFICATIONS_POLL_MS = 60_000;
const MAX_VISIBLE = 8;

/**
 * Bandeja de avisos in-app (Figma 23). El contador sale de las notificaciones no leídas reales:
 * se actualiza al marcarlas, al abrir la bandeja y cada minuto.
 */
export function NotificationsPopover({ role }: { role: Role }) {
  const router = useRouter();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const list = await api<AppNotification[]>('/notifications');
      setItems(list);
      setNow(Date.now());
      setError(null);
    } catch (err) {
      setError(describeApiError(err, 'No se pudieron cargar los avisos.'));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const poll = setInterval(() => void load(), NOTIFICATIONS_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unread = unreadCount(items);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void load();
  }

  async function markAllRead() {
    const stamp = new Date().toISOString();
    const before = items;
    setItems((cur) => cur.map((n) => (n.readAt ? n : { ...n, readAt: stamp })));
    try {
      await api('/notifications/read-all', { method: 'PATCH' });
    } catch (err) {
      setItems(before);
      setError(describeApiError(err, 'No se pudieron marcar los avisos como leídos.'));
    }
  }

  async function openNotification(n: AppNotification) {
    const target = notificationTarget(n.type, role);
    setOpen(false);
    router.push(target.href);
    if (n.readAt) return;
    setItems((cur) =>
      cur.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)),
    );
    try {
      await api(`/notifications/${n.id}/read`, { method: 'PATCH' });
    } catch {
      // Si falla, el próximo refresco lo vuelve a mostrar como no leído.
      void load();
    }
  }

  const visible = items.slice(0, MAX_VISIBLE);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unread > 0 ? `Avisos: ${unread} sin leer` : 'Avisos: no tenés avisos sin leer'}
        className={cn(
          'relative inline-flex cursor-pointer items-center gap-2 rounded-[10px] border bg-surface text-sm text-text transition-colors focus-visible:outline-2 focus-visible:outline-accent',
          'size-10 justify-center md:h-10 md:w-auto md:px-4',
          open || unread > 0 ? 'border-accent/60' : 'border-border hover:border-border-strong',
        )}
      >
        <Bell aria-hidden="true" className="size-[18px] md:hidden" />
        <span
          aria-hidden="true"
          className={cn(
            'hidden size-1.5 rounded-full md:block',
            unread > 0 ? 'bg-accent' : 'bg-text-muted',
          )}
        />
        <span aria-hidden="true" className="hidden font-mono text-[13px] md:inline">
          {unreadLabel(unread)}
        </span>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-fg md:hidden"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Avisos recientes"
          className="absolute top-full right-0 z-50 mt-2 w-[min(380px,calc(100vw-2rem))] rounded-[14px] border border-accent/50 bg-surface-alt p-4 shadow-lg"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-medium text-text">Avisos recientes</h2>
              {unread > 0 && (
                <span className="rounded-[4px] bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-fg uppercase">
                  {unread} {unread === 1 ? 'nuevo' : 'nuevos'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={unread === 0}
              className="cursor-pointer text-xs text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-40"
            >
              Marcar leídos
            </button>
          </div>

          {error && (
            <p role="alert" className="mb-2 text-xs text-danger-text">
              {error}
            </p>
          )}

          {!loaded ? (
            <p className="py-6 text-center text-sm text-text-muted">Cargando…</p>
          ) : visible.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-muted">No tenés avisos por ahora.</p>
          ) : (
            <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
              {visible.map((n) => {
                const target = notificationTarget(n.type, role);
                const isUnread = n.readAt === null;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => void openNotification(n)}
                      className="flex w-full cursor-pointer gap-2.5 rounded-[10px] border border-border bg-surface p-3 text-left transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-1.5 size-1.5 shrink-0 rounded-full',
                          isUnread ? 'bg-accent' : 'bg-transparent',
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'block text-sm',
                            isUnread ? 'font-medium text-text' : 'text-text-secondary',
                          )}
                        >
                          {n.title}
                          {isUnread && <span className="sr-only"> (sin leer)</span>}
                        </span>
                        <span className="mt-0.5 block text-xs text-text-muted">{n.body}</span>
                        <span className="mt-1.5 flex items-center gap-1 font-mono text-[11px] text-accent-text">
                          {formatRelative(n.createdAt, now)} · {target.label}
                          <ArrowRight aria-hidden="true" className="size-3" />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <PushToggle />
        </div>
      )}
    </div>
  );
}
