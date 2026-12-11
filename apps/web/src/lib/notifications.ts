/** Tipos y helpers de la bandeja de avisos (`/api/notifications`). */

export type NotificationType =
  | 'DUE_SOON'
  | 'DEBT_ONE'
  | 'ACCESS_BLOCKED'
  | 'ROUTINE_ASSIGNED'
  | 'PAYMENT_CONFIRMED'
  | 'PAYROLL_PAID';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type Role = 'ADMIN' | 'TRAINER' | 'MEMBER';

/** Destino y rótulo del acceso rápido de cada tipo de aviso. */
export function notificationTarget(
  type: NotificationType,
  role: Role,
): { href: string; label: string } {
  switch (type) {
    case 'DUE_SOON':
    case 'DEBT_ONE':
    case 'ACCESS_BLOCKED':
      return { href: '/member/invoices', label: 'Ver mis cuotas' };
    case 'PAYMENT_CONFIRMED':
      return { href: '/member/invoices', label: 'Ver mis pagos' };
    case 'ROUTINE_ASSIGNED':
      return { href: '/member/routines', label: 'Abrir mis rutinas' };
    case 'PAYROLL_PAID':
      return role === 'ADMIN'
        ? { href: '/admin/payroll', label: 'Ver nómina' }
        : { href: '/trainer/salary', label: 'Ver mis nóminas' };
  }
}

export const unreadCount = (items: AppNotification[]): number =>
  items.filter((n) => n.readAt === null).length;

/** "hace 5 min", "hace 3 h", "ayer", "hace 4 días"; a partir de una semana, la fecha. */
export function formatRelative(iso: string, now: number): string {
  const diffMin = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'ahora';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Texto del botón de avisos: "2 avisos", "1 aviso" o "Avisos" si no hay pendientes. */
export function unreadLabel(count: number): string {
  if (count === 0) return 'Avisos';
  return `${count} ${count === 1 ? 'aviso' : 'avisos'}`;
}
